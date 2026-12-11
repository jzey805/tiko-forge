# Xiaolin: Privacy Policy

_Last updated: 11 December 2026_

Xiaolin is a Forge app for Jira Service Management. It runs entirely on Atlassian's Forge platform ("Runs on Atlassian"). It has no servers of its own and sends no data outside Atlassian.

## What Xiaolin stores
For each repair request it tracks, Xiaolin stores the following in Forge storage inside your Atlassian site:
- the request key and the resident's request text
- the triage result: trade, urgency and location
- the Atlassian account IDs of the reporter and the assigned technician
- the history of status changes, for example "technician said fixed" or "resident confirmed"

App settings (service project, technician per trade, reminder timing) are stored the same way.

## What Xiaolin does not do
- It does not send data to any third-party service.
- It does not sell, share or use data for advertising.
- It does not give medical, safety or first-aid advice.

## AI
If an admin turns on "Use Forge LLM for triage" in Settings, request text is sent to Atlassian's Forge LLMs to classify it. This is off by default. Rovo agent features use Atlassian Rovo under your site's own Rovo settings.

## Deleting data
Uninstalling Xiaolin removes the app's Forge storage, under Atlassian's Forge data-retention rules. Jira requests and comments stay in your Jira site, where you can delete them in Jira.

## Contact
Open an issue in this project's repository.
