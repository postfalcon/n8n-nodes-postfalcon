# n8n-nodes-postfalcon

n8n nodes for [Postfalcon](https://postfalcon.co), the open-source social media scheduler. Write a post
once in a workflow and Postfalcon publishes it on schedule to **Mastodon, Bluesky, Threads, LinkedIn,
Pinterest, TikTok, YouTube, Telegram, Facebook Pages and Instagram**.

Works with postfalcon.co or your own self-hosted Postfalcon
([one-command install](https://github.com/postfalcon/postfalcon)), so a fully self-hosted n8n +
Postfalcon setup posts to ten networks with no per-post API fees.

## Install

This is a **verified** n8n node: on n8n Cloud, and in self-hosted n8n with verified community
nodes enabled, search for **Postfalcon** in the nodes panel on the canvas and add it. No install
step.

If your self-hosted n8n doesn't show it, an admin can enable verified community nodes, or install
it by hand: **Settings → Community Nodes → Install**, enter `n8n-nodes-postfalcon`
([n8n's guide](https://docs.n8n.io/integrations/community-nodes/installation/)).

## Credentials

1. In Postfalcon, open **Settings → API access for agents → Generate API token** (it starts with `pf_`).
2. In n8n, create a **Postfalcon API** credential and paste the token.
3. Self-hosting Postfalcon? Set **Base URL** to your server's address, e.g. `https://postfalcon.example.com`.

## Nodes

### Postfalcon

| Resource | Operations |
| --- | --- |
| Post | Create, Get, Get Many, Update, Delete |
| Account | Get Many |

**Create a post**: pick one or more accounts (several = cross-post, one post per account), write the
text, and choose **Schedule**, **Publish Now** or **Save as Draft**. Optional:

- **Media**: names of binary fields from earlier nodes (e.g. `data` from Google Drive or an AI image
  node), and/or public image/video URLs. Up to 10 per post.
- **Alt texts**: one per line, in media order.
- **Repeat** daily/weekly/monthly, with an optional end date.
- **TikTok** privacy and comment/duet/stitch settings, **YouTube** title, visibility and made-for-kids.
  Without them Postfalcon uses the safe defaults (TikTok: only me; YouTube: private).

The node is **usable as an AI Agent tool**, so an n8n AI Agent can schedule posts itself.

**Update** can change the text, reschedule, unschedule (status Draft), retry a failed post (status
Scheduled) or publish now.

### Postfalcon Trigger

Starts a workflow when a post is **published** or **fails**. The node registers the webhook in
Postfalcon when you activate the workflow and removes it when you deactivate it, and checks each
delivery's `X-Postfalcon-Signature`.

Requirements: n8n must be reachable over **https**; on postfalcon.co webhooks are a Team/Pro feature
(self-hosted Postfalcon includes them).

## Example workflows

- RSS feed → AI summary → Postfalcon (schedule tomorrow 9am on Bluesky, Mastodon and LinkedIn)
- Google Sheets content calendar → Postfalcon (one row = one scheduled post)
- Postfalcon Trigger (post failed) → Slack / email alert

## Prefer MCP?

Postfalcon also runs an MCP server at `https://postfalcon.co/mcp` (or `<your server>/mcp`). An n8n AI
Agent can use it through the **MCP Client Tool** node with `Authorization: Bearer pf_...`.

## Links

- [Postfalcon API docs](https://postfalcon.co/api-docs)
- [Postfalcon on GitHub](https://github.com/postfalcon/postfalcon)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/)

## License

MIT
