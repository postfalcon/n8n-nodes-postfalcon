import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions;

export async function postfalconBaseUrl(this: Context): Promise<string> {
	const credentials = await this.getCredentials('postfalconApi');
	return String(credentials.baseUrl || 'https://postfalcon.co').replace(/\/+$/, '');
}

/** Calls Postfalcon's REST API (/api/v1) with the user's API token. */
export async function postfalconApiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
): Promise<unknown> {
	const options: IHttpRequestOptions = {
		method,
		url: `${await postfalconBaseUrl.call(this)}/api/v1${path}`,
		json: true,
	};
	if (body !== undefined) options.body = body;
	if (qs !== undefined) options.qs = qs;
	try {
		return await this.helpers.httpRequestWithAuthentication.call(this, 'postfalconApi', options);
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}

export interface FilePart {
	buffer: Buffer;
	fileName: string;
	mimeType: string;
}

/**
 * Builds a multipart/form-data body by hand, so the package needs no runtime dependencies
 * (a requirement for n8n's verified community nodes). Postfalcon accepts repeated fields for
 * arrays and JSON strings for per-platform options in multipart requests.
 */
export function buildMultipart(
	fields: Array<[string, string]>,
	files: FilePart[],
): { body: Buffer; contentType: string } {
	const boundary = `----PostfalconN8n${Date.now().toString(16)}${Math.floor(Math.random() * 1e9).toString(16)}`;
	const chunks: Buffer[] = [];
	for (const [name, value] of fields) {
		chunks.push(
			Buffer.from(
				`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
				'utf8',
			),
		);
	}
	for (const file of files) {
		const safeName = file.fileName.replace(/["\r\n]/g, '');
		chunks.push(
			Buffer.from(
				`--${boundary}\r\nContent-Disposition: form-data; name="media"; filename="${safeName}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
				'utf8',
			),
		);
		chunks.push(file.buffer);
		chunks.push(Buffer.from('\r\n', 'utf8'));
	}
	chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
	return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Sends a multipart request; Postfalcon names uploaded files by their extension, so keep one. */
export async function postfalconMultipartRequest(
	this: IExecuteFunctions,
	path: string,
	fields: Array<[string, string]>,
	files: FilePart[],
): Promise<unknown> {
	const { body, contentType } = buildMultipart(fields, files);
	const options: IHttpRequestOptions = {
		method: 'POST',
		url: `${await postfalconBaseUrl.call(this)}/api/v1${path}`,
		body,
		headers: { 'Content-Type': contentType, Accept: 'application/json' },
	};
	try {
		const response = await this.helpers.httpRequestWithAuthentication.call(
			this,
			'postfalconApi',
			options,
		);
		if (Buffer.isBuffer(response)) return JSON.parse(response.toString('utf8'));
		return typeof response === 'string' ? JSON.parse(response) : response;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}

const EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'video/mp4': 'mp4',
	'video/quicktime': 'mov',
	'video/webm': 'webm',
};

/** Gives a file name an extension matching its type when it has none. */
export function withExtension(fileName: string, mimeType: string): string {
	if (/\.[a-z0-9]{2,5}$/i.test(fileName)) return fileName;
	const ext = EXTENSIONS[mimeType] ?? mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') ?? 'bin';
	return `${fileName || 'media'}.${ext}`;
}

/** Splits a comma- or newline-separated field into trimmed, non-empty values. */
export function splitList(value: string, separator: RegExp = /[\n,]/): string[] {
	return value
		.split(separator)
		.map((v) => v.trim())
		.filter(Boolean);
}
