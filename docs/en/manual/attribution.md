---
title: Attribution & campaigns
description: Understand which marketing efforts and traffic sources are driving visitors to your site with UTM tracking, attribution models, and referrer analysis.
---

# Attribution & campaigns

The Attribution tab shows you where your visitors are coming from. It picks up UTM parameters and referrer data automatically, so you get a clear picture of how your marketing channels are performing without any extra setup.

## Summary cards

Four summary cards at the top give you a quick overview:

- **Total Sessions** - The total number of sessions in the selected date range.
- **Top Channel** - The channel driving the most traffic.
- **Top Referrer** - The referring domain sending the most visitors.
- **Campaign Sessions** - The number of sessions attributed to UTM campaigns.

## Attribution model toggle

A toggle at the top lets you switch between two attribution models:

- **First Touch** - Credit goes to the first source that brought the visitor to your site.
- **Last Touch** - Credit goes to the most recent source before the conversion or session.

Switching the model updates all tables and charts on the page.

## UTM campaign tracking

Usage Tracker captures and parses UTM parameters from incoming URLs out of the box. Here are the parameters it tracks:

| Parameter | Description | Example |
|---|---|---|
| `utm_source` | Identifies which site or platform sent the traffic. | `google`, `newsletter`, `twitter` |
| `utm_medium` | Identifies the marketing medium or channel. | `cpc`, `email`, `social` |
| `utm_campaign` | Identifies the specific campaign name or promotion. | `spring_sale`, `product_launch` |
| `utm_term` | Identifies paid search keywords. | `analytics+tool`, `web+tracking` |
| `utm_content` | Differentiates similar content or links within the same campaign. | `header_link`, `sidebar_banner` |

## Traffic Sources

A Traffic Sources section shows the distribution of traffic across channels using progress bars. Each channel displays the number of sessions and its share of overall traffic, making it easy to compare channels at a glance.

## Campaign Performance table

The Campaign Performance table lists each campaign with the following columns:

- **Campaign** - The campaign name from `utm_campaign`.
- **Source** - The traffic source from `utm_source`.
- **Medium** - The marketing medium from `utm_medium`.
- **Sessions** - The number of sessions attributed to this campaign.
- **Conversions** - The number of goal conversions from campaign visitors.
- **Conversion Rate** - The percentage of campaign sessions that resulted in a conversion.

## Source and medium analysis

The attribution dashboard breaks down traffic by source and medium. You will see:

- **Top sources** - The referring sources that bring in the most traffic.
- **Medium breakdown** - How traffic is distributed across marketing mediums (organic, paid, social, email, referral).

## Source quality scoring

The Attribution tab includes a source quality scoring table that ranks each traffic source by an overall quality score. The score is calculated from engagement signals such as session duration, pages per session, bounce rate, and conversion rate. This helps you distinguish between sources that drive high volumes of traffic and sources that drive high-quality traffic.

| Column | Description |
|---|---|
| **Source** | The traffic source or referrer domain. |
| **Sessions** | Total sessions from this source. |
| **Quality Score** | Composite score based on engagement and conversion signals. |
| **Avg Duration** | Average session duration for visitors from this source. |
| **Bounce Rate** | Percentage of single-page sessions from this source. |
| **Conversion Rate** | Percentage of sessions that completed a goal. |

## Engagement quality per source

Each traffic source also shows an engagement quality metric that summarizes how actively visitors from that source interact with your content. This metric factors in scroll depth, click activity, and time on site, giving you a single indicator of visitor engagement beyond just conversion rates.

## Referrer tracking

Beyond UTM parameters, the attribution tab also tracks referring domains and URLs:

- **Referrer analysis** - A detailed breakdown of which domains and URLs are sending visitors your way.
- **Channel grouping** - Traffic is automatically sorted into channels:
  - **Campaign** - Visits that include UTM parameters.
  - **Direct** - Visits with no referrer.
  - **Organic Search** - Visits from search engines.
  - **Social** - Visits from social media platforms.
  - **Referral** - Visits from other websites.

<ScreenshotPair dark="/screenshots/attribution.png" light="/screenshots/attribution-light.png" caption="The attribution tab showing UTM campaign tracking, source/medium analysis, and referrer breakdown." />
