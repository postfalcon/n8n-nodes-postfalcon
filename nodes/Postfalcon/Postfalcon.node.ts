import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	type FilePart,
	postfalconApiRequest,
	postfalconMultipartRequest,
	splitList,
	withExtension,
} from './GenericFunctions';

const REPEAT_OPTIONS = [
	{ name: 'Daily', value: 'daily' },
	{ name: 'Monthly', value: 'monthly' },
	{ name: 'Weekly', value: 'weekly' },
];

const STATUS_OPTIONS = [
	{ name: 'Canceled', value: 'canceled' },
	{ name: 'Draft', value: 'draft' },
	{ name: 'Failed', value: 'failed' },
	{ name: 'Posted', value: 'posted' },
	{ name: 'Posting', value: 'posting' },
	{ name: 'Scheduled', value: 'scheduled' },
];

function toIso(this: IExecuteFunctions, value: unknown, field: string, itemIndex: number): string {
	const date = new Date(String(value));
	if (Number.isNaN(date.getTime())) {
		throw new NodeOperationError(this.getNode(), `${field} is not a valid date: ${String(value)}`, {
			itemIndex,
		});
	}
	return date.toISOString();
}

export class Postfalcon implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Postfalcon',
		name: 'postfalcon',
		icon: { light: 'file:postfalcon.svg', dark: 'file:postfalcon.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Schedule social media posts to Mastodon, Bluesky, Threads, LinkedIn, Pinterest, TikTok, YouTube, Telegram, Facebook and Instagram',
		defaults: { name: 'Postfalcon' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postfalconApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Post', value: 'post' },
				],
				default: 'post',
			},

			// ---------------------------------------------------------------- account
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'List your connected social accounts',
						action: 'Get many accounts',
					},
				],
				default: 'getAll',
			},

			// ---------------------------------------------------------------- post
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['post'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Schedule, publish or draft a post on one or more accounts',
						action: 'Create a post',
					},
					{ name: 'Delete', value: 'delete', description: 'Delete a post', action: 'Delete a post' },
					{ name: 'Get', value: 'get', description: 'Get a post', action: 'Get a post' },
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'List your posts',
						action: 'Get many posts',
					},
					{
						name: 'Update',
						value: 'update',
						description: 'Change, reschedule or publish a post',
						action: 'Update a post',
					},
				],
				default: 'create',
			},

			// post: create
			{
				displayName: 'Account Names or IDs',
				name: 'accountIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getAccounts' },
				required: true,
				default: [],
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
				description:
					'Accounts to post to. Pick several to cross-post (one post per account). Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Content',
				name: 'content',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
				description: 'Text of the post',
			},
			{
				displayName: 'When',
				name: 'when',
				type: 'options',
				options: [
					{
						name: 'Publish Now',
						value: 'now',
						description: 'Publish within the next minute',
					},
					{ name: 'Save as Draft', value: 'draft', description: 'Save without scheduling' },
					{ name: 'Schedule', value: 'schedule', description: 'Publish at a set date and time' },
				],
				default: 'schedule',
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
			},
			{
				displayName: 'Scheduled For',
				name: 'scheduledFor',
				type: 'dateTime',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['post'], operation: ['create'], when: ['schedule'] } },
				description: 'When to publish. Must be in the future.',
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['create'] } },
				options: [
					{
						displayName: 'Alt Texts',
						name: 'altTexts',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						description: 'Image descriptions, one per line, in the same order as the media',
					},
					{
						displayName: 'Media Binary Fields',
						name: 'binaryProperties',
						type: 'string',
						default: '',
						placeholder: 'data',
						description:
							'Comma-separated names of binary fields on the input item to attach (images or videos, up to 10)',
					},
					{
						displayName: 'Media URLs',
						name: 'mediaUrls',
						type: 'string',
						typeOptions: { rows: 2 },
						default: '',
						description:
							'Public image or video URLs to attach, separated by commas or new lines. n8n downloads them and uploads them to Postfalcon.',
					},
					{
						displayName: 'Repeat',
						name: 'repeatInterval',
						type: 'options',
						options: REPEAT_OPTIONS,
						default: 'weekly',
						description: 'Publish again on this interval (needs a scheduled time)',
					},
					{
						displayName: 'Repeat Until',
						name: 'repeatUntil',
						type: 'dateTime',
						default: '',
						description: 'Stop repeating after this date',
					},
					{
						displayName: 'TikTok: Allow Comments',
						name: 'tiktokAllowComment',
						type: 'boolean',
						default: false,
					},
					{
						displayName: 'TikTok: Allow Duets',
						name: 'tiktokAllowDuet',
						type: 'boolean',
						default: false,
					},
					{
						displayName: 'TikTok: Allow Stitches',
						name: 'tiktokAllowStitch',
						type: 'boolean',
						default: false,
					},
					{
						displayName: 'TikTok: Privacy Level',
						name: 'tiktokPrivacyLevel',
						type: 'options',
						options: [
							{ name: 'Followers', value: 'FOLLOWER_OF_CREATOR' },
							{ name: 'Friends', value: 'MUTUAL_FOLLOW_FRIENDS' },
							{ name: 'Only Me', value: 'SELF_ONLY' },
							{ name: 'Public', value: 'PUBLIC_TO_EVERYONE' },
						],
						default: 'SELF_ONLY',
						description: 'Who can see the TikTok video. Without it, Postfalcon posts as Only Me.',
					},
					{
						displayName: 'YouTube: Made for Kids',
						name: 'youtubeMadeForKids',
						type: 'boolean',
						default: false,
					},
					{
						displayName: 'YouTube: Title',
						name: 'youtubeTitle',
						type: 'string',
						default: '',
						description: 'Video title (up to 100 characters)',
					},
					{
						displayName: 'YouTube: Visibility',
						name: 'youtubePrivacyStatus',
						type: 'options',
						options: [
							{ name: 'Private', value: 'private' },
							{ name: 'Public', value: 'public' },
							{ name: 'Unlisted', value: 'unlisted' },
						],
						default: 'private',
						description: 'Without it, Postfalcon uploads as private',
					},
				],
			},

			// post: get / delete / update
			{
				displayName: 'Post ID',
				name: 'postId',
				type: 'string',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['post'], operation: ['get', 'delete', 'update'] } },
			},

			// post: getAll
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				displayOptions: { show: { resource: ['post', 'account'], operation: ['getAll'] } },
				description: 'Whether to return all results or only up to a given limit',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				displayOptions: {
					show: { resource: ['post', 'account'], operation: ['getAll'], returnAll: [false] },
				},
				description: 'Max number of results to return',
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['getAll'] } },
				options: [
					{
						displayName: 'Account Name or ID',
						name: 'accountId',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getAccounts' },
						default: '',
						description:
							'Only posts for this account. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
					},
					{
						displayName: 'Status',
						name: 'status',
						type: 'multiOptions',
						options: STATUS_OPTIONS,
						default: [],
					},
				],
			},

			// post: update
			{
				displayName: 'Update Fields',
				name: 'updateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['post'], operation: ['update'] } },
				options: [
					{
						displayName: 'Content',
						name: 'content',
						type: 'string',
						typeOptions: { rows: 4 },
						default: '',
					},
					{
						displayName: 'Publish Now',
						name: 'publishNow',
						type: 'boolean',
						default: false,
						description: 'Whether to publish within the next minute',
					},
					{
						displayName: 'Repeat',
						name: 'repeatInterval',
						type: 'options',
						options: [{ name: 'Never', value: 'none' }, ...REPEAT_OPTIONS],
						default: 'none',
					},
					{
						displayName: 'Repeat Until',
						name: 'repeatUntil',
						type: 'dateTime',
						default: '',
					},
					{
						displayName: 'Scheduled For',
						name: 'scheduledFor',
						type: 'dateTime',
						default: '',
					},
					{
						displayName: 'Status',
						name: 'status',
						type: 'options',
						options: STATUS_OPTIONS,
						default: 'draft',
						description: 'Set to Draft to unschedule, or Scheduled to retry a failed post',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getAccounts(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const accounts = (await postfalconApiRequest.call(this, 'GET', '/social-accounts')) as IDataObject[];
				return accounts.map((account) => ({
					name: `${account.display_name ?? account.external_account_id} (${account.platform})`,
					value: account.id as number,
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				let results: IDataObject[] = [];

				if (resource === 'account' && operation === 'getAll') {
					results = (await postfalconApiRequest.call(this, 'GET', '/social-accounts')) as IDataObject[];
					results = limitResults.call(this, results, i);
				} else if (resource === 'post' && operation === 'create') {
					results = await createPost.call(this, i);
				} else if (resource === 'post' && operation === 'get') {
					const id = encodeURIComponent(this.getNodeParameter('postId', i) as string);
					results = [(await postfalconApiRequest.call(this, 'GET', `/posts/${id}`)) as IDataObject];
				} else if (resource === 'post' && operation === 'delete') {
					const id = this.getNodeParameter('postId', i) as string;
					await postfalconApiRequest.call(this, 'DELETE', `/posts/${encodeURIComponent(id)}`);
					results = [{ id, deleted: true }];
				} else if (resource === 'post' && operation === 'getAll') {
					const filters = this.getNodeParameter('filters', i) as IDataObject;
					const qs: IDataObject = {};
					if (Array.isArray(filters.status) && filters.status.length) qs.status = filters.status.join(',');
					if (filters.accountId) qs.social_account_id = filters.accountId;
					results = (await postfalconApiRequest.call(this, 'GET', '/posts', undefined, qs)) as IDataObject[];
					results = limitResults.call(this, results, i);
				} else if (resource === 'post' && operation === 'update') {
					results = [await updatePost.call(this, i)];
				} else {
					throw new NodeOperationError(this.getNode(), `Unsupported operation: ${resource} ${operation}`, {
						itemIndex: i,
					});
				}

				for (const json of results) returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError || error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error, {
						itemIndex: i,
						description: error.description ?? undefined,
					});
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function limitResults(this: IExecuteFunctions, results: IDataObject[], i: number): IDataObject[] {
	const returnAll = this.getNodeParameter('returnAll', i) as boolean;
	if (returnAll) return results;
	return results.slice(0, this.getNodeParameter('limit', i) as number);
}

async function createPost(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const accountIds = (this.getNodeParameter('accountIds', i) as Array<string | number>).map(Number);
	const content = this.getNodeParameter('content', i) as string;
	const when = this.getNodeParameter('when', i) as string;
	const extra = this.getNodeParameter('additionalFields', i) as IDataObject;

	if (!accountIds.length) {
		throw new NodeOperationError(this.getNode(), 'Choose at least one account', { itemIndex: i });
	}

	const body: IDataObject = { social_account_ids: accountIds, content };
	if (when === 'now') body.publish_now = true;
	if (when === 'schedule') {
		body.scheduled_for = toIso.call(this, this.getNodeParameter('scheduledFor', i), 'Scheduled For', i);
	}
	if (extra.repeatInterval && when !== 'draft') body.repeat_interval = extra.repeatInterval;
	if (extra.repeatUntil) body.repeat_until = toIso.call(this, extra.repeatUntil, 'Repeat Until', i);

	const tiktok: IDataObject = {};
	if (extra.tiktokPrivacyLevel) tiktok.privacy_level = extra.tiktokPrivacyLevel;
	if (extra.tiktokAllowComment !== undefined) tiktok.allow_comment = extra.tiktokAllowComment;
	if (extra.tiktokAllowDuet !== undefined) tiktok.allow_duet = extra.tiktokAllowDuet;
	if (extra.tiktokAllowStitch !== undefined) tiktok.allow_stitch = extra.tiktokAllowStitch;
	if (Object.keys(tiktok).length) body.tiktok_options = tiktok;

	const youtube: IDataObject = {};
	if (extra.youtubeTitle) youtube.title = extra.youtubeTitle;
	if (extra.youtubePrivacyStatus) youtube.privacy_status = extra.youtubePrivacyStatus;
	if (extra.youtubeMadeForKids !== undefined) youtube.made_for_kids = extra.youtubeMadeForKids;
	if (Object.keys(youtube).length) body.youtube_options = youtube;

	const files = await collectMedia.call(this, i, extra);
	const altTexts = extra.altTexts ? splitList(extra.altTexts as string, /\n/) : [];

	let response: IDataObject;
	if (files.length === 0) {
		response = (await postfalconApiRequest.call(this, 'POST', '/posts', body)) as IDataObject;
	} else {
		const fields: Array<[string, string]> = [];
		for (const id of accountIds) fields.push(['social_account_ids', String(id)]);
		for (const [key, value] of Object.entries(body)) {
			if (key === 'social_account_ids') continue;
			fields.push([key, typeof value === 'object' ? JSON.stringify(value) : String(value)]);
		}
		if (altTexts.length) fields.push(['alt_texts', JSON.stringify(altTexts)]);
		response = (await postfalconMultipartRequest.call(this, '/posts', fields, files)) as IDataObject;
	}

	// One account returns the post; several return { crosspost_group_id, posts }.
	if (Array.isArray(response.posts)) {
		return (response.posts as IDataObject[]).map((post) => ({
			...post,
			crosspost_group_id: response.crosspost_group_id,
		}));
	}
	return [response];
}

async function collectMedia(
	this: IExecuteFunctions,
	i: number,
	extra: IDataObject,
): Promise<FilePart[]> {
	const files: FilePart[] = [];

	for (const property of splitList((extra.binaryProperties as string) ?? '', /,/)) {
		const binary = this.helpers.assertBinaryData(i, property);
		const buffer = await this.helpers.getBinaryDataBuffer(i, property);
		files.push({
			buffer,
			mimeType: binary.mimeType,
			fileName: withExtension(binary.fileName ?? property, binary.mimeType),
		});
	}

	for (const url of splitList((extra.mediaUrls as string) ?? '')) {
		const response = (await this.helpers.httpRequest({
			method: 'GET',
			url,
			encoding: 'arraybuffer',
			returnFullResponse: true,
		})) as { body: ArrayBuffer | Buffer; headers: IDataObject };
		const mimeType = String(response.headers['content-type'] ?? 'application/octet-stream')
			.split(';')[0]
			.trim();
		if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) {
			throw new NodeOperationError(this.getNode(), `${url} is not an image or video (${mimeType})`, {
				itemIndex: i,
			});
		}
		let lastSegment = url.split(/[?#]/)[0].split('/').pop() ?? '';
		try {
			lastSegment = decodeURIComponent(lastSegment);
		} catch {
			// keep the raw segment
		}
		files.push({
			buffer: Buffer.from(response.body as ArrayBuffer),
			mimeType,
			fileName: withExtension(lastSegment || 'media', mimeType),
		});
	}

	if (files.length > 10) {
		throw new NodeOperationError(this.getNode(), 'A post can have at most 10 media files', {
			itemIndex: i,
		});
	}
	return files;
}

async function updatePost(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const id = this.getNodeParameter('postId', i) as string;
	const fields = this.getNodeParameter('updateFields', i) as IDataObject;
	const body: IDataObject = {};
	if (fields.content) body.content = fields.content;
	if (fields.scheduledFor) body.scheduled_for = toIso.call(this, fields.scheduledFor, 'Scheduled For', i);
	if (fields.status) body.status = fields.status;
	if (fields.repeatInterval) body.repeat_interval = fields.repeatInterval === 'none' ? null : fields.repeatInterval;
	if (fields.repeatUntil) body.repeat_until = toIso.call(this, fields.repeatUntil, 'Repeat Until', i);
	if (fields.publishNow) body.publish_now = true;
	if (Object.keys(body).length === 0) {
		throw new NodeOperationError(this.getNode(), 'Add at least one field to update', { itemIndex: i });
	}
	return (await postfalconApiRequest.call(this, 'PATCH', `/posts/${encodeURIComponent(id)}`, body)) as IDataObject;
}
