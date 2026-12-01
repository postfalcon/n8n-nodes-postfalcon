import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class PostfalconApi implements ICredentialType {
	name = 'postfalconApi';

	displayName = 'Postfalcon API';

	icon: Icon = { light: 'file:postfalcon.svg', dark: 'file:postfalcon.dark.svg' };

	documentationUrl = 'https://postfalcon.co/api-docs';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://postfalcon.co',
			placeholder: 'https://postfalcon.example.com',
			description:
				'Address of your Postfalcon server. Leave as is for postfalcon.co; change it if you self-host.',
		},
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'In Postfalcon, open Settings → API access for agents → Generate API token. It starts with pf_.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/social-accounts',
		},
	};
}
