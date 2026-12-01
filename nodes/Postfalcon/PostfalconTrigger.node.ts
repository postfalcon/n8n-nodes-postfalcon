import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { postfalconApiRequest } from './GenericFunctions';

export class PostfalconTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Postfalcon Trigger',
		name: 'postfalconTrigger',
		icon: { light: 'file:postfalcon.svg', dark: 'file:postfalcon.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when Postfalcon publishes a post or a post fails',
		defaults: { name: 'Postfalcon Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'postfalconApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'Webhooks need an https address for n8n and, on postfalcon.co, the Team or Pro plan. Self-hosted Postfalcon includes them.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: [
					{ name: 'Post Failed', value: 'post.failed', description: 'A scheduled post could not be published' },
					{ name: 'Post Published', value: 'post.published', description: 'A post went out' },
				],
				default: ['post.published', 'post.failed'],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const url = this.getNodeWebhookUrl('default');
				const hooks = (await postfalconApiRequest.call(this, 'GET', '/webhooks')) as IDataObject[];
				const existing = hooks.find((hook) => hook.url === url);
				if (!existing || !data.secret || data.webhookId !== existing.id) return false;
				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				const url = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];

				// A hook left over from an earlier activation has no secret we know; replace it.
				const hooks = (await postfalconApiRequest.call(this, 'GET', '/webhooks')) as IDataObject[];
				for (const hook of hooks.filter((h) => h.url === url)) {
					await postfalconApiRequest.call(this, 'DELETE', `/webhooks/${hook.id}`);
				}

				const created = (await postfalconApiRequest.call(this, 'POST', '/webhooks', {
					url,
					events,
				})) as IDataObject;
				data.webhookId = created.id;
				data.secret = created.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.webhookId !== undefined) {
					try {
						await postfalconApiRequest.call(this, 'DELETE', `/webhooks/${data.webhookId}`);
					} catch (error) {
						// Usually it was already deleted in Postfalcon; nothing else to clean up.
						this.logger.warn(
							`Postfalcon Trigger: could not delete webhook ${String(data.webhookId)}: ${(error as Error).message}`,
						);
					}
				}
				delete data.webhookId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const secret = this.getWorkflowStaticData('node').secret as string | undefined;
		const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
		const signature = String(req.headers['x-postfalcon-signature'] ?? '');

		if (secret && rawBody) {
			const expected = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
			const valid =
				signature.length === expected.length &&
				timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
			if (!valid) {
				const res = this.getResponseObject();
				res.status(401).send('invalid signature').end();
				return { noWebhookResponse: true };
			}
		}

		const body = this.getBodyData();
		return { workflowData: [this.helpers.returnJsonArray([body])] };
	}
}
