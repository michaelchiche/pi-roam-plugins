# Changelog

## Unreleased

- Support Pi Roam 1.12.0, including its component-test API and provider model metadata.
- Follow Pi Roam’s language for controls, errors, accessible labels and drafts. English is the fallback; French remains available.
- Stop draft preparation without losing notes. Resuming in the same dialog reuses the requested private thread even when creation was delayed.
- Check the parent’s available providers and models so a stale default no longer blocks a private draft.

## [0.1.0]

- First standalone release, extracted from `satochiche.visualizations` 0.2.0.
