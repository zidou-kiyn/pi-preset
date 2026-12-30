# models.json template

**Apply models.json template** replaces `~/.pi/agent/models.json` with [the preset template](../templates/models.json). The template defines nine chat models across three providers. It includes compatibility settings, reasoning levels, context limits, modalities and prices. Replace the endpoint and API key placeholders:

| Provider | API | Models | Placeholder `baseUrl` | Placeholder `apiKey` |
|---|---|---|---|---|
| `openai-proxy` | `openai-responses` | GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna | `https://your-openai-relay.example.invalid/v1` | `$OPENAI_PROXY_API_KEY` |
| `anthropic-proxy` | `anthropic-messages` | Claude Fable 5.2, Claude Opus 5.6, Claude Sonnet 5.6, Claude Haiku 5.5 | `https://your-anthropic-relay.example.invalid` | `$ANTHROPIC_PROXY_API_KEY` |
| `deepseek-proxy` | `openai-responses` | DeepSeek V4.1 Flash | `https://your-deepseek-relay.example.invalid/v1` | `$DEEPSEEK_PROXY_API_KEY` |

The flow (TUI only):

1. **Fill in or keep.** Either enter a base URL and API key for each provider (the key prompt is masked), or skip the prompts. An empty answer, and every provider when you skip, keeps the provider's current value from your existing `models.json`, or the template placeholder when there is none. A key written as `$NAME` is read by pi from that environment variable, so the placeholders already work if you export `OPENAI_PROXY_API_KEY` and so on.
2. **Default provider and model.** Two selectors pick `defaultProvider` and `defaultModel` for `settings.json`. The template's defaults, [`templates/settings.json`](../templates/settings.json) (`anthropic-proxy` / `claude-opus-5-6`), come first.
3. **Review.** A summary lists the file being replaced, providers that disappear because they are not in the template, each provider's endpoint and where its key comes from, the two `settings.json` keys, and any placeholders left. Keys are never shown. Enter applies, Esc writes nothing.

`models.json` is replaced as a whole: the previous file is kept as `models.json.preset-bak`, the new one is written atomically with mode `0600`. Into `settings.json` go `defaultProvider`, `defaultModel`, and the template's `modelThinkingLevels` for models that have no level yet: `medium` for Claude Fable 5.2 and GPT-6.3 Astra; `high` for Claude Opus 5.6; `xhigh` for Claude Sonnet 5.6; `max` for DeepSeek V4.1 Flash, Claude Haiku 5.5, GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna. A level you saved yourself (Ctrl+S in `/thinking`) is never replaced. These upgrades replace the old model entries rather than adding aliases: saved thinking levels remain keyed to their exact model ID, so a new model starts at its template level unless you have already saved a level for that new ID. The template also fills missing per-model compaction reserves (see below). Everything else in `settings.json` stays. Running it again with the same answers writes nothing. Open `/model` afterwards to load the models; restart pi for the new settings to take effect.

The providers target subscription relays (a ChatGPT or Claude subscription exposed as an API by a relay), so their parameters follow the subscription catalogs rather than the pay-as-you-go API ones:

- **OpenAI** thinking levels use the ChatGPT-subscription (`openai-codex`) mapping: `minimal` is served as `low`. GPT-6.3 Astra and GPT-6.2 Sol cannot disable reasoning, so `off` is unavailable for them; both reject a literal `none` or `minimal` effort, which is why `minimal` maps to `low` rather than passing through. GPT-6.1 Terra and GPT-6 Luna send `none`. All four GPT models use the 872k `max_context_window` in the [OpenAI Codex catalog](https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json), not the smaller default `context_window` or the 1.05M API limit. Prices are OpenAI's list prices, including the long-context tier above 272k input tokens. Per 1M tokens, Astra is $8 / $40 / $0.40 cache hit, Sol is $2 / $10 / $0.10, and Terra is $1 / $5 / $0.05. Above 272k input tokens, input and cache rates double and output rates increase 1.5× for the whole request. The provider enables `additional_tools` and client-side tool search (`supportsAdditionalTools`, `supportsToolSearch`): tools added mid-session are sent as anchored additions instead of rewriting the tool list, which keeps the cached prefix.
- **Compatibility flags** mirror what pi's bundled catalog enables for these models and were verified end to end through two different subscription relays:
  - OpenAI: `supportsOpenAIGrammarTools` (grammar-constrained tools go out as native OpenAI custom tools), `supportsMidConvoSystemMessages` (mid-conversation developer messages stay in place instead of being folded into the leading system prompt, which would break the cached prefix), `supportsExplicitPromptCacheMode` (the cache TTL goes out as `prompt_cache_options`; the bundled catalog sets it only for `api.openai.com` and the relay accepted a request carrying it), and `supportsMidConvoEffort` (a thinking-level change mid-session goes out as a `configuration_update` item instead of a changed `reasoning.effort`, so it keeps the cached prefix, and the relay accepted that item too).
  - Anthropic: `supportsMidConvoEffort` (changing the thinking level mid-session keeps the prompt cache and binds thinking blocks), `supportsMidConvoSystemMessages`, `supportsMidConvoToolChanges`, and `supportsEagerToolInputStreaming`. 

  If your relay rejects one of the enabled flags, set it to `false` in `models.json` after applying the template.
- **Claude** follows the subscription: 1M context on every listed model, Pi’s catalog limits of 32 MiB and 600 images per request, the 1h prompt cache (pi prices 1h cache writes at 2× input on its own), and Fable 5.2 / Opus 5.6 / Sonnet 5.6 / Haiku 5.5 marked as rejecting `temperature`. Fable 5.2 uses always-on adaptive thinking and costs $8 / $40 / $0.20 cache hit per 1M tokens, with a $10 short-cache write rate. Haiku 5.5 is the only one that can turn thinking `off`; its prices step up above 100k input tokens ($0.10 / $0.50 below, $0.50 / $2.50 above).
- **DeepSeek** is the pay-as-you-go API, so its prices are DeepSeek's own peak rates (off-peak is half): V4.1 Flash $0.30 / $1.20 / $0.006 cache hit per 1M tokens. It takes `low`, `high`, and `max` (`off` sends `none`); pi's default `medium` runs as `high`, DeepSeek's own default. No cache lifetime is declared, so nothing pays for cache warming.

## Output limits and automatic compaction

Reasoning and the visible answer share the output budget. Pi 1.11 reduces it as the conversation grows, leaving a safety margin of 15% of estimated input at the thresholds below. For example, with 800k input tokens DeepSeek would have only 80k left for output. The template sets `compaction.modelOverrides` by exact provider and model ID to leave room for a full response:

| Models | Context | Maximum output | `reserveTokens` | Auto-compact above |
|---|---:|---:|---:|---:|
| DeepSeek | 1M | 384k | 470000 | 530k |
| Claude | 1M | 128k | 250000 | 750k |
| GPT | 872k | 128k | 232000 | 640k |

These are triggers, not guarantees. A large tool result can cross the threshold in a single turn, and relays can impose lower limits. At 640k input Pi allows 96k for its safety margin, leaving 136k for the 128k GPT output ceiling.

Applying the template leaves global settings (including whether auto-compaction is enabled) unchanged. Per-model reserves take precedence over the global reserve. Custom per-model reserves and `keepRecentTokens` survive. The template migrates exact old defaults: `{ "reserveTokens": 180000 }` becomes 232000 for the four GPT models, and pre-0.4 overrides of `{ "reserveTokens": 500000 }` are replaced for DeepSeek Flash and removed for retired IDs.

Model-update references: [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra), [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol), [Fable 5.2](https://platform.claude.com/docs/en/models/fable-5-2/overview), and [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing). Mythos 5.2 is not included because [access requires verification](https://www.anthropic.com/claude-fable-and-mythos-5-2).

To add another provider, edit `models.json` by hand or ask pi to do it; pi's own `docs/models-configuration.md` lists every provider, model, and compatibility field. Re-applying the template removes providers that are not in it, so keep a copy of hand-added ones.
