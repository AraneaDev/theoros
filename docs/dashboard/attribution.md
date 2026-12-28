# Attribution

Where visitors come from, and which sources bring people who stay.

![Attribution tab with channels, campaigns and the quality of each source](../images/dashboard/attribution.png)

## Channels

| Channel | A visit counts here when |
|---|---|
| Campaign | The link had UTM parameters |
| Organic search | It came from a search engine |
| Social | It came from a social network |
| Referral | It came from another website |
| Direct | There was no referrer |

**First touch** credits the source that brought a visitor first, **last touch** the most recent one. The switch changes every table on the page.

## Campaigns

Add UTM parameters to the links in your newsletter or advertisement:

```text
https://example.com/?utm_source=newsletter&utm_medium=email&utm_campaign=spring
```

`utm_source`, `utm_medium`, `utm_campaign`, `utm_term` and `utm_content` are recognised. The campaign table shows the sessions and conversions of each.

## Quality of a source

A source that brings many visitors can still bring the wrong ones. The quality score combines session duration, pages per session, bounce rate and conversions.
