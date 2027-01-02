# 默认包与上游插件的实测上下文

**有交互界面的 RPC 和非交互的打印模式不同。** 使用 Astra 模板，原生 Pi 无 MCP 时约 1,206 token。默认包在 RPC 中约 7,493，连接 Chrome 与 Termius 后约 7,545。这里的比较只衡量请求内容，不证明代码质量或完成速度。

## 计量口径

- Pi 1.12.0、Node 24.16.0、Astra Responses 模板、High。61 个本机 CLI/RPC 场景，模型与 MCP 使用本地模拟服务，不消耗模型额度。工具真实注册，网页工具只调用启用开关，没有发起搜索。[采样与复测](../README.md#逐项审计上下文)。
- o200k_base 估算，合计为系统/开发者文本与工具数组紧凑 JSON（包含 additional_tools）。不计协议外壳、用户输入、工具结果、个人指令和服务端额外内容。路径统一为 /preset 和 /tmp/audit。**不是账单**，缓存命中也不等于不占窗口。MCP 连接时序、接口、配置和技能都可能影响数据。
- 默认包包含 10 个 npm 插件、原作者的 Apply Patch 和本地扩展。Matt 以原生技能目录注册，遵循上游的自动发现标记。

| 配置 | 系统 | 工具 | 合计 | 声明数 |
| :--- | ---: | ---: | ---: | ---: |
| 原生 | 533 | 673 | 1206 | 4 |
| 原生 + Matt 原始技能 | 1569 | 673 | 2242 | 4 |
| 原生 + 双 MCP | 731 | 1175 | 1906 | 5 |
| 默认包 · 打印 | 2609 | 3825 | 6434 | 19 |
| 默认包 · 打印 + 双 MCP | 2837 | 3687 | 6524 | 13 |
| 默认包 · RPC | 2877 | 4616 | 7493 | 20 |
| 默认包 · RPC + 双 MCP | 3067 | 4478 | 7545 | 14 |
| 上一行再调用 web_enable 后 | 3402 | 5585 | 8987 | 18 |

双 MCP 使用 Code Mode，子代理把部分工具转为按需调用，所以声明数量减少。不能把 MCP 与各插件独测结果直接相加。最后一行是第二次请求，包含启用后的增量声明和系统更新，并非每轮追加。模型不支持动态增加工具时，Web Access 可在首轮直接声明四个工具。

## 扩展逐项增量

每次仅在原生上加一个入口，不加提示模板、技能索引或 MCP。除 Ask 的 RPC 行外均为打印模式。零仅表示未增加首轮提示和工具；使用时仍可能产生费用。

| 入口 | 系统差值 | 工具差值 | 总差值 |
| :--- | ---: | ---: | ---: |
| `ask:rpc` | 268 | 791 | 1059 |
| `extensions/cache-retention.ts` | 0 | 0 | 0 |
| `extensions/compact-tools.ts` | 0 | 0 | 0 |
| `extensions/escape-over-ssh.ts` | 0 | 0 | 0 |
| `extensions/idle-keepwarm.ts` | 0 | 0 | 0 |
| `extensions/inherit-model.ts` | 0 | 0 | 0 |
| `extensions/matt-skills.ts` | 0 | 0 | 0 |
| `extensions/pi-preset.ts` | 0 | 0 | 0 |
| `extensions/secret-redact.ts` | 0 | 0 | 0 |
| `extensions/termius.ts` | 0 | 0 | 0 |
| `extensions/vibrant-footer.ts` | 0 | 0 | 0 |
| `node_modules/pi-workspace-history/.pi/extensions/workspace-history.ts` | 0 | 0 | 0 |
| `node_modules/pi-wtf/index.ts` | 0 | 0 | 0 |
| `node_modules/@ff-labs/pi-fff/src/index.ts` | 370 | 754 | 1124 |
| `node_modules/@juicesharp/rpiv-ask-user-question/index.ts` | 0 | 0 | 0 |
| `node_modules/@juicesharp/rpiv-todo/index.ts` | 445 | 726 | 1171 |
| `node_modules/pi-better-render/src/pi/index.ts` | 0 | 0 | 0 |
| `node_modules/pi-subagents/bundle/index.js` | 17 | 1419 | 1436 |
| `node_modules/pi-web-access/dist/index.js` | 48 | 64 | 112 |
| `extensions/blackhole.ts` | 103 | 290 | 393 |
| `vendor/pi-apply-patch/src/index.ts` | -30 | -101 | -131 |
| `node_modules/pi-context-view/src/index.ts` | 0 | 0 | 0 |

- 上游 Blackhole 的首轮差值包含 recall 和规则。初次安装且没有已有配置时后台记忆关闭；一次本地 RPC 试验执行两次普通提示，再请求压缩，得到非空摘要，共计两次模型请求。更长对话、回退、显式启用记忆和召回结果要另算。
- Subagents 的单项不含额外的 council-mode 索引。子任务各自请求模型，费用与会话继承和执行内容有关。六个提示模板调用后才展开。
- Better Render 改变终端显示，脱敏在本地执行，FFF 搜索结果、问答结果、Todo 更新和远程输出按实际长度计算。Termius 服务端不是预设的独立模型。

## 真实请求原文

本次 RPC + 双 MCP 相对原生新增的系统行（路径已归一化，按出现顺序，空行除外）。未加入全局 Working Style 或 Git 规则。原生 edit/write 的规则不再出现，由补丁工具替代。

```text
- ffgrep: Grep contents
- fffind: Find files by path or glob
- ask_user_question: Ask the user up to 4 structured questions (2-4 options each) when requirements are ambiguous
- todo: Manage a task list to track multi-step progress
- web_enable: If tools for web search, source checking, content fetching, stored-result retrieval are not already available, call web_enable first whenever current, external, or linked information could help; the tools appear on the next model request.
- recall: Search active-lineage history or open refs; refs+query searches refs first
- apply_patch: Apply Codex-format file patches with apply_patch
- tool_search: Search for tools that are not loaded yet and load the matches
- codemode: Run JavaScript that calls other tools
- ffgrep: prefer bare identifiers as patterns. Literal queries are most efficient.
- ffgrep: use definitions_only: true to try declarations, exact matches, fuzzy declarations, then fuzzy matches. Exact stages finish before fallback; fuzzy stages have a two-second budget. Empty stages advance with a notice.
- ffgrep: if all stages find nothing, the tool suggests files from a broader search while preserving exclusions. Suggestions are not declaration results.
- ffgrep: keep module words in path, e.g. '**/*billing*client*/**'. Use exclude for noise ('test/,*.min.js').
- ffgrep: caseSensitive: true when you need exact case (smart-case otherwise).
- ffgrep: returned source lines verify declaration locations. Do not re-read identical lines; read more only for additional context. Ranking includes recency, not semantic relevance.
- fffind: matches the WHOLE path, not just the filename — `profile` hits `chrome/browser/profiles/x.cc` too.
- fffind: keep queries to 1-2 terms; extra words narrow.
- fffind: use for paths, not content. Use ffgrep for content.
- fffind: for exact path matches use a glob in `path` — e.g. path: '**/profile.h' for exact filename, or path: 'src/**/profile.h' scoped to a subtree. Bare patterns are fuzzy.
- fffind: to list everything inside a directory, pass path: 'dir/**' with an empty or wildcard pattern instead of using pattern alone.
- fffind: use exclude: 'test/,*.min.js' to cut noise in large repos.
- Use ask_user_question whenever the user's request is underspecified and you cannot proceed without concrete decisions — you can ask up to 4 questions per invocation.
- Each question MUST have 2-4 options. Every option requires a concise label (1-5 words) and a description explaining what the choice means or its trade-offs. The user can additionally type a custom answer via the automatically appended "Type something." row on every question, or press Esc to abandon the questionnaire. Do NOT author "Other" or "Type something." labels yourself — reserved labels are rejected at runtime.
- Set multiSelect: true when multiple answers are valid. Provide an options[].preview markdown string when an option benefits from richer side-by-side context (mockups, code snippets, diagrams, configs) — single-select only. The "Type something." row is appended to every question; in preview mode it expands to the full pane width while typing so the custom answer is not cramped into the narrow options column. If you recommend a specific option, make that the first option and append "(Recommended)" to its label.
- Do not stack multiple ask_user_question calls back-to-back — group all clarifying questions into one invocation.
- Use `todo` for complex work with 3+ steps, when the user gives you a list of tasks, or immediately after receiving new instructions to capture requirements. Skip it for single trivial tasks and purely conversational requests.
- When starting a task from the todo list, mark it in_progress BEFORE beginning work. Mark it completed IMMEDIATELY when done — never batch completions. Exactly one task in_progress at a time.
- Never mark a task completed if tests are failing, the implementation is partial, or you hit unresolved errors — keep it in_progress and create a new task for the blocker instead.
- Task status is a 4-state machine: pending → in_progress → completed, plus deleted as a tombstone. Pass activeForm (present-continuous label, e.g. 'researching existing tool') when marking in_progress.
- To change a task's status, call update with the task id and the target status, e.g. {"action":"update","id":3,"status":"completed"} or {"action":"update","id":3,"status":"in_progress","activeForm":"writing tests"}. status is the field that changes the task; an update without a mutable field (status or another) is rejected.
- Use blockedBy to express dependencies (A is blocked by B). On create, pass blockedBy as the initial set. On update, use addBlockedBy / removeBlockedBy (additive merge — do not resend the full array). Cycles are rejected.
- To create several independent tasks at once, pass create with tasks: [{subject}, ...]. Do not also pass subject. tasks[] cannot blockedBy each other (ids do not exist until the call commits); create the prerequisite first, then the dependent with blockedBy. Dependency chains stay single-create.
- list hides tombstoned (deleted) tasks by default; pass includeDeleted:true to see them. Pass status to filter by a single status.
- Subject must be short and imperative (e.g. 'Research existing tool'); description is for long-form detail. activeForm is a present-continuous label shown while in_progress.
- Use `recall` to reopen history or search within a known ref before asking the user to repeat work.
- A `recall` refs+query call returns search hits and a scope header, not entry or memory bodies; call `recall` with refs only to open them.
- Recall omits refs and search hits already in the current context window; search older history instead of duplicating live context.
- Use apply_patch for file edits instead of mutating files through bash, Python scripts, heredocs, or shell redirection.
- After apply_patch succeeds, do not re-read the edited files just to confirm the patch applied.
- Use codemode to batch independent tool calls (Promise.allSettled), chain them, or filter large output, instead of many separate calls.
<skills>
The following skills provide specialized instructions for specific tasks.
Use the read tool to load a skill's file when the task matches its description.
Resolve relative paths against the skill's directory (parent of SKILL.md). Use absolute paths in tool calls.
<available_skills>
  <skill>
    <name>code-review</name>
    <description>Review the changes since a fixed point (commit, branch, tag, or merge-base) along two axes: Standards (does the code follow this repo&apos;s documented coding standards?) and Spec (does the code match what the originating issue/spec asked for?). Runs both reviews in parallel sub-agents and reports them side by side. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to &quot;review since X&quot;.</description>
    <location>/preset/skills-store/mattpocock/code-review/SKILL.md</location>
  </skill>
  <skill>
    <name>codebase-design</name>
    <description>Shared vocabulary for designing deep modules. Use when the user wants to design or improve a module&apos;s interface, find deepening opportunities, decide where a seam goes, make code more testable or AI-navigable, or when another skill needs the deep-module vocabulary.</description>
    <location>/preset/skills-store/mattpocock/codebase-design/SKILL.md</location>
  </skill>
  <skill>
    <name>diagnosing-bugs</name>
    <description>Diagnosis loop for hard bugs and performance regressions. Use when the user says &quot;diagnose&quot;/&quot;debug this&quot;, or reports something broken/throwing/failing/slow.</description>
    <location>/preset/skills-store/mattpocock/diagnosing-bugs/SKILL.md</location>
  </skill>
  <skill>
    <name>domain-modeling</name>
    <description>Build and sharpen a project&apos;s domain model. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, or recording or editing an ADR.</description>
    <location>/preset/skills-store/mattpocock/domain-modeling/SKILL.md</location>
  </skill>
  <skill>
    <name>grilling</name>
    <description>Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any &apos;grill&apos; trigger phrases.</description>
    <location>/preset/skills-store/mattpocock/grilling/SKILL.md</location>
  </skill>
  <skill>
    <name>pr</name>
    <description>Use when writing a PR body.</description>
    <location>/preset/skills-store/mattpocock/pr/SKILL.md</location>
  </skill>
  <skill>
    <name>prototype</name>
    <description>Build a throwaway prototype to answer a design question. Use when the user wants to sanity-check whether a state model or logic feels right, or explore what a UI should look like.</description>
    <location>/preset/skills-store/mattpocock/prototype/SKILL.md</location>
  </skill>
  <skill>
    <name>research</name>
    <description>Investigate a question against high-trust primary sources and capture the findings as a Markdown file in the repo. Use when the user wants a topic researched, docs or API facts gathered, or reading legwork delegated to a background agent.</description>
    <location>/preset/skills-store/mattpocock/research/SKILL.md</location>
  </skill>
  <skill>
    <name>tdd</name>
    <description>Test-driven development. Use when the user wants to build features or fix bugs test-first, mentions &quot;red-green-refactor&quot;, or wants integration tests.</description>
    <location>/preset/skills-store/mattpocock/tdd/SKILL.md</location>
  </skill>
  <skill>
    <name>wizard</name>
    <description>Generate an interactive bash wizard that walks a human through steps only they can perform. Use when provisioning infrastructure, setting up credentials or CI secrets, walking an unfamiliar third-party dashboard, or running a one-off migration or cutover. Don&apos;t invoke this for steps the agent can perform itself.</description>
    <location>/preset/skills-store/mattpocock/wizard/SKILL.md</location>
  </skill>
  <skill>
    <name>writing-for-agents</name>
    <description>Writing documents for agents. Use when creating or editing skills, or modifying AGENTS.md or CLAUDE.md.</description>
    <location>/preset/skills-store/mattpocock/writing-for-agents/SKILL.md</location>
  </skill>
  <skill>
    <name>council-mode</name>
    <description>Run a bounded supervisor-mediated advisor council. Use when the user asks for council mode, asks to convene advisors, debate a decision, cross-examine recommendations, or run /council.</description>
    <location>/preset/node_modules/pi-subagents/skills/council-mode/SKILL.md</location>
  </skill>
</available_skills>
</skills>
<codemode>
Namespaces of tools scripts can call; a namespace is not a tool, api("<namespace>") shows its tools:
- mcp__chrome_devtools: Chrome DevTools: inspect and interact with pages, capture screenshots and trace network or performance. Use the current page state to target elements and check the resulting state after changes.
- mcp__termius: Termius SSH/SFTP: inspect inventory, run authorized commands and transfer files. Resolve duplicate labels by host ID. Check exit status. Never request credentials in chat or bypass a denied operation.
- subagents: pi-subagents: schedules, missions, worktrees and lanes, agent files, watchdog, panes, spawn budget, child commands
</codemode>
```

<details>
<summary>首轮工具声明及 web_enable 后追加的四个声明（为方便阅读已缩进）</summary>

```json
{
  "first": [
    {
      "type": "function",
      "name": "read",
      "description": "Read the contents of a file. Supports text files and images (jpg, png, gif, webp, bmp). Images are sent as attachments. For text files, output is truncated to 2000 lines or 50KB (whichever is hit first). Use offset/limit for large files. When you need the full file, continue with offset until complete.\n\nCodemode: `tools.read(args)` resolves to `string | { data: string; mimeType: string; note: string; type: \"image\"; }`.",
      "parameters": {
        "type": "object",
        "required": [
          "path",
          "offset",
          "limit"
        ],
        "properties": {
          "path": {
            "type": "string",
            "description": "Path to the file to read (relative or absolute)"
          },
          "offset": {
            "anyOf": [
              {
                "type": "number",
                "description": "Line number to start reading from (1-indexed)"
              },
              {
                "type": "null"
              }
            ]
          },
          "limit": {
            "anyOf": [
              {
                "type": "number",
                "description": "Maximum number of lines to read"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "additionalProperties": false
      },
      "strict": true
    },
    {
      "type": "function",
      "name": "bash",
      "description": "Execute a bash command in the current working directory. Returns stdout and stderr. Output is truncated to last 2000 lines or 50KB (whichever is hit first). If truncated, full output is saved to a temp file. Optionally provide a timeout in seconds.\n\nCodemode: `tools.bash(args)` resolves to `{ output, truncated, full_output_path?, full_output_error?, exit_code, wall_time_seconds }`.",
      "parameters": {
        "type": "object",
        "required": [
          "command",
          "timeout"
        ],
        "properties": {
          "command": {
            "type": "string",
            "description": "Shell command to execute"
          },
          "timeout": {
            "anyOf": [
              {
                "type": "number",
                "description": "Timeout in seconds (optional, no default timeout)"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "additionalProperties": false
      },
      "strict": true
    },
    {
      "type": "function",
      "name": "ffgrep",
      "description": "Grep file contents. Smart-case, auto-detects regex vs literal, git-aware. Results are ranked by frecency (most-accessed files first); matches within a file stay in source order. Default limit 20.",
      "parameters": {
        "type": "object",
        "required": [
          "pattern"
        ],
        "properties": {
          "definitions_only": {
            "type": "boolean",
            "description": "Return matching declarations. If none are found, report that and return other matches."
          },
          "pattern": {
            "type": "string",
            "description": "Search pattern (literal text or regex)"
          },
          "path": {
            "type": "string",
            "description": "Path constraint. Directory prefix (src/ or src/foo/), bare filename with extension (main.rs), or glob (*.ts, src/**/*.cc, {src,lib}/**). Applied to the full repo-relative path. Absolute, ~/, and ../ paths outside the workspace are also supported and searched with a separate index."
          },
          "exclude": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            ],
            "description": "Exclude paths (comma/space-separated or array). Same syntax as path: directory prefix ('test/'), filename with extension ('config.json'), or glob ('*.min.js', '**/*.{rs,go}'). A leading '!' is optional and ignored — both 'test/' and '!test/' work. Example: 'test/,*.min.js,!vendor/'."
          },
          "caseSensitive": {
            "type": "boolean",
            "description": "Force case-sensitive matching. Default uses smart-case (case-insensitive when pattern is all lowercase)."
          },
          "context": {
            "type": "number",
            "description": "Context lines before+after each match (0-20)"
          },
          "limit": {
            "type": "number",
            "description": "Max matches (default 20)"
          },
          "cursor": {
            "type": "string",
            "description": "Pagination cursor from previous result"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "fffind",
      "description": "Fuzzy path search and glob search. Matches against the whole repo-relative path, not just the filename. Frecency-ranked, git-aware. Multi-word = narrower (AND). Default limit 30.",
      "parameters": {
        "type": "object",
        "required": [
          "pattern"
        ],
        "properties": {
          "pattern": {
            "type": "string",
            "description": "Fuzzy filename search and glob search. Frecency-ranked, git-aware. Multi-word = narrower (AND) not bound to order, use for multi word related concept search. Prefer this over ls/find/bash as the first exploration step whenever the user names a concept, feature, or symbol — it surfaces the relevant files in one call. Only use ls/read on a directory when you specifically need the alphabetical layout of an unknown repo, or when a concept search returned nothing."
          },
          "path": {
            "type": "string",
            "description": "Path constraint. Directory prefix (src/ or src/foo/), bare filename with extension (main.rs), or glob (*.ts, src/**/*.cc, {src,lib}/**). Applied to the full repo-relative path. Absolute, ~/, and ../ paths outside the workspace are also supported and searched with a separate index."
          },
          "exclude": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            ],
            "description": "Exclude paths (comma/space-separated or array). Same syntax as path: directory prefix ('test/'), filename with extension ('config.json'), or glob ('*.min.js', '**/*.{rs,go}'). A leading '!' is optional and ignored — both 'test/' and '!test/' work. Example: 'test/,*.min.js,!vendor/'."
          },
          "limit": {
            "type": "number",
            "description": "Max results per page (default 30)"
          },
          "cursor": {
            "type": "string",
            "description": "Pagination cursor from previous result"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "ask_user_question",
      "description": "Ask the user one or more structured questions during execution. Use when you need to:\n1. Gather user preferences or requirements\n2. Clarify ambiguous instructions\n3. Get decisions on implementation choices as you work\n4. Offer choices to the user about what direction to take\n\nUsage notes:\n- Users can type a custom answer via the automatically appended \"Type something.\" row on every question or press Esc to abandon the questionnaire. Do NOT author \"Other\" or \"Type something.\" labels yourself — reserved labels are rejected at runtime.\n- Use multiSelect: true when multiple answers are valid. The \"Type something.\" row is available on every question, including when options carry a `preview`; in preview mode it expands to the full pane width while typing so the custom answer is not cramped into the narrow options column.\n- If you recommend a specific option, make that the first option in the list and add \"(Recommended)\" at the end of the label.\n\nPreview feature:\nUse the optional `preview` field on options when presenting concrete artifacts that users need to visually compare:\n- ASCII mockups of UI layouts or components\n- Code snippets showing different implementations\n- Diagram variations\n- Configuration examples\n\nPreview content is rendered as markdown in a monospace box. Multi-line text with newlines is supported. When any option has a preview, the UI switches to a side-by-side layout with a vertical option list on the left and preview on the right. Do not use previews for simple preference questions where labels and descriptions suffice. Note: previews are only supported for single-select questions (not multiSelect).",
      "parameters": {
        "type": "object",
        "required": [
          "questions"
        ],
        "properties": {
          "questions": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "question",
                "header",
                "options"
              ],
              "properties": {
                "question": {
                  "type": "string",
                  "description": "The complete question to ask the user. Should be clear, specific, and end with a question mark. Example: \"Which library should we use for date formatting?\" If multiSelect is true, phrase it accordingly, e.g. \"Which features do you want to enable?\""
                },
                "header": {
                  "type": "string",
                  "maxLength": 16,
                  "description": "MAX 16 CHARACTERS — hard limit, requests over the limit are rejected. Very short chip/tag shown next to the question. Examples: \"Auth method\", \"Library\", \"Approach\"."
                },
                "options": {
                  "type": "array",
                  "items": {
                    "type": "object",
                    "required": [
                      "label",
                      "description"
                    ],
                    "properties": {
                      "label": {
                        "type": "string",
                        "maxLength": 60,
                        "description": "MAX 60 CHARACTERS — hard limit, requests over the limit are rejected. The display text for this option that the user will see and select. Should be concise (1-5 words) and clearly describe the choice."
                      },
                      "description": {
                        "type": "string",
                        "description": "Explanation of what this option means or what will happen if chosen. Useful for providing context about trade-offs or implications."
                      },
                      "preview": {
                        "type": "string",
                        "description": "Optional preview content rendered when this option is focused. Use for mockups, code snippets, or visual comparisons that help users compare options. See the tool description for the expected content format."
                      }
                    }
                  },
                  "minItems": 2,
                  "maxItems": 4,
                  "description": "The available choices for this question. Must have 2-4 options. Each option should be a distinct, mutually exclusive choice (unless multiSelect is enabled). The 'Type something.' row is appended automatically — do NOT author it."
                },
                "multiSelect": {
                  "type": "boolean",
                  "default": false,
                  "description": "Set to true to allow the user to select multiple options instead of just one. Use when choices are not mutually exclusive."
                }
              }
            },
            "minItems": 1,
            "maxItems": 4,
            "description": "Questions to ask the user (1-4 questions)"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "todo",
      "description": "Manage a task list for tracking multi-step progress. Actions: create (new task, or several independent tasks at once via tasks[]), update (change status/fields/dependencies), list (all tasks, optionally filtered by status), get (single task details), delete (tombstone), clear (reset all). Status: pending → in_progress → completed, plus deleted tombstone. Use this to plan and track multi-step work like research, design, and implementation.",
      "parameters": {
        "type": "object",
        "required": [
          "action"
        ],
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "create",
              "update",
              "list",
              "get",
              "delete",
              "clear"
            ],
            "description": "Required in every call — the operation to perform: create (one task by subject, or several with tasks[]), update (change an existing task by id), list, get (one task by id), delete (tombstone by id), clear (reset all)."
          },
          "subject": {
            "type": "string",
            "description": "Task subject line (required for create unless tasks[] is set)"
          },
          "description": {
            "type": "string",
            "description": "Long-form task description"
          },
          "activeForm": {
            "type": "string",
            "description": "Present-continuous spinner label shown while status is in_progress (e.g. 'writing tests')"
          },
          "status": {
            "type": "string",
            "enum": [
              "pending",
              "in_progress",
              "completed",
              "deleted"
            ],
            "description": "Set this task's status (update): one of pending, in_progress, completed, deleted. When action is list, filters returned tasks by this status."
          },
          "blockedBy": {
            "type": "array",
            "items": {
              "type": "number"
            },
            "description": "Initial blockedBy ids (create only)"
          },
          "addBlockedBy": {
            "type": "array",
            "items": {
              "type": "number"
            },
            "description": "Task ids to add to blockedBy (update only, additive merge)"
          },
          "removeBlockedBy": {
            "type": "array",
            "items": {
              "type": "number"
            },
            "description": "Task ids to remove from blockedBy (update only, additive merge)"
          },
          "owner": {
            "type": "string",
            "description": "Agent/owner assigned to this task"
          },
          "metadata": {
            "type": "object",
            "patternProperties": {
              "^.*$": {}
            },
            "description": "Arbitrary metadata; pass null value for a key to delete that key on update"
          },
          "id": {
            "type": "number",
            "description": "Task id (required for update, get, delete)"
          },
          "includeDeleted": {
            "type": "boolean",
            "description": "If true, list action returns deleted (tombstoned) tasks as well. Default: false."
          },
          "tasks": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "subject"
              ],
              "properties": {
                "subject": {
                  "type": "string",
                  "description": "Task subject line"
                },
                "description": {
                  "type": "string",
                  "description": "Long-form task description"
                },
                "activeForm": {
                  "type": "string",
                  "description": "Present-continuous spinner label shown while status is in_progress (e.g. 'writing tests')"
                },
                "blockedBy": {
                  "type": "array",
                  "items": {
                    "type": "number"
                  },
                  "description": "Existing task ids this item waits on. Cannot name another item in this same batch; create the prerequisite first, then the dependent with blockedBy."
                },
                "owner": {
                  "type": "string",
                  "description": "Agent/owner assigned to this task"
                },
                "metadata": {
                  "type": "object",
                  "patternProperties": {
                    "^.*$": {}
                  },
                  "description": "Arbitrary metadata"
                }
              }
            },
            "description": "Batch create: independent tasks in one call, one-of with subject. The whole list is validated then committed together. Items cannot blockedBy each other; create the prerequisite first, then the dependent with blockedBy."
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "subagent",
      "description": "Start child agents: one with agent and task, several in parallel with tasks. A background run wakes you when it finishes.\n\nCodemode: `tools.subagent(args)` resolves to `{ runIds, background, text }`.",
      "parameters": {
        "type": "object",
        "properties": {
          "agent": {
            "type": "string",
            "description": "Agent name: scout reads, worker edits, reviewer reviews; subagent_agents lists all"
          },
          "task": {
            "type": "string",
            "description": "The child starts cold: goal, paths, what to return"
          },
          "tasks": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "agent",
                "task"
              ],
              "properties": {
                "agent": {
                  "type": "string"
                },
                "task": {
                  "type": "string"
                },
                "cwd": {
                  "type": "string"
                },
                "model": {
                  "type": "string",
                  "description": "Omit: the top-level model, else the same default as model"
                },
                "label": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 80
                }
              },
              "additionalProperties": false
            },
            "minItems": 1
          },
          "cwd": {
            "type": "string"
          },
          "model": {
            "type": "string",
            "description": "Omit: the agent's model, else this session's; a CLI agent without one uses its CLI's default"
          },
          "context": {
            "type": "string",
            "enum": [
              "fresh",
              "fork"
            ],
            "description": "fork: the child gets this chat"
          },
          "worktree": {
            "type": "boolean",
            "description": "Own git worktree from a clean checkout; one writer per folder"
          },
          "output": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "boolean"
              }
            ],
            "description": "Report file; false: none"
          },
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "timeoutMs": {
            "type": "integer",
            "minimum": 1
          },
          "async": {
            "type": "boolean",
            "description": "Omit: runs in the background. false: waits for the result here (not from codemode scripts)"
          },
          "options": {
            "type": "object",
            "description": "Rare launch fields: docs/tool-reference.md"
          }
        },
        "additionalProperties": false
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "subagent_wait",
      "description": "Block until runs finish; only when this turn needs the result. Scripts call subagent_status({id}), subagent_stop({ids}), subagent_workflow (workflow scripts) and the other subagent_* tools; describeTool(name) shows a tool's fields, searchTools finds one by task (\"schedule\").",
      "parameters": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "all": {
            "type": "boolean"
          },
          "nonBlocking": {
            "type": "boolean"
          },
          "stopOnAttention": {
            "type": "boolean"
          },
          "timeoutMs": {
            "type": "integer",
            "minimum": 1
          }
        },
        "additionalProperties": false
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "contact_supervisor",
      "description": "Contact the parent/supervisor session for a blocking decision, structured interview, or progress update.",
      "parameters": {
        "type": "object",
        "required": [
          "reason"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "need_decision",
              "interview_request",
              "progress_update"
            ]
          },
          "message": {
            "type": "string"
          },
          "interview": {
            "type": "object",
            "additionalProperties": true
          }
        },
        "additionalProperties": false
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "web_enable",
      "description": "Enable configured pi-web-access tools for web research and content retrieval. Does not search or fetch. Enabled tools are available on the next model request; disabled capabilities remain unavailable.",
      "parameters": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "recall",
      "description": "Search active-lineage session history or open exact refs. Leading refs (#N, #N-M, #N:text/#N:path, sticky mN aliases, 12-hex ids) open entries or memory; with a query they become the search scope, falling back to the whole lineage only when the scope has no matches. source:file lists touched files without a query and searches write/edit content with one.",
      "parameters": {
        "type": "object",
        "properties": {
          "query": {
            "type": "string",
            "description": "Search text or regex. Leading refs are parsed; later ref-like text stays query text."
          },
          "refs": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            ],
            "description": "Exact refs to open: #123, #123-147, #123:text, #123:path, a sticky mN alias, or a 12-hex memory id. String or array; invalid tokens are reported and valid refs still open."
          },
          "source": {
            "type": "string",
            "description": "all (default) or file (case-insensitive); file with no query lists the touched-file aggregate, with a query searches write/edit content scoped to refs."
          },
          "page": {
            "type": "number",
            "description": "Page number (positive integer, 1-based). Search pages hold 5 hits; refs-only pages hold 10 items; touched-file pages are budget-limited."
          }
        }
      },
      "strict": false
    },
    {
      "type": "custom",
      "name": "apply_patch",
      "description": "Use the `apply_patch` tool to edit files. This is a FREEFORM tool, so do not wrap the patch in JSON.",
      "format": {
        "type": "grammar",
        "syntax": "lark",
        "definition": "start: begin_patch hunk+ end_patch\nbegin_patch: \"*** Begin Patch\" LF\nend_patch: \"*** End Patch\" LF?\n\nhunk: add_hunk | delete_hunk | update_hunk\nadd_hunk: \"*** Add File: \" filename LF add_line+\ndelete_hunk: \"*** Delete File: \" filename LF\nupdate_hunk: \"*** Update File: \" filename LF change_move? change?\n\nfilename: /(.+)/\nadd_line: \"+\" /(.*)/ LF -> line\n\nchange_move: \"*** Move to: \" filename LF\nchange: (change_context | change_line)+ eof_line?\nchange_context: (\"@@\" | \"@@ \" /(.+)/) LF\nchange_line: (\"+\" | \"-\" | \" \") /(.*)/ LF\neof_line: \"*** End of File\" LF\n\n%import common.LF\n"
      }
    },
    {
      "type": "function",
      "name": "tool_search",
      "description": "# Tool discovery\n\nSearches over deferred tool metadata with BM25 and exposes matching tools for the next model call.\n\nSome of the tools, such as tools of MCP servers, may not have been provided to you upfront, and you should use this tool (`tool_search`) to search for the required tools. For MCP tool discovery, always use `tool_search`.",
      "parameters": {
        "type": "object",
        "required": [
          "query"
        ],
        "properties": {
          "query": {
            "type": "string",
            "description": "Search query for deferred tools."
          },
          "limit": {
            "type": "number",
            "description": "Maximum number of tools to return. Defaults to 8."
          }
        }
      },
      "strict": false
    },
    {
      "type": "custom",
      "name": "codemode",
      "description": "Run JavaScript in a sandbox: the input is the raw body of an async function (not JSON, no code fence). Tools are `await tools.<name>(args)`: the tools you are offered, and the tools and namespaces in the `codemode` section. Calls resolve to JSON values, or text for tools without an output type, and reject on failure, unless a tool with an output type resolves with a value reporting it (check its fields). Only what you `return` or `text()` comes back, so filter, join and count inside the script. The sandbox is plain JavaScript without Node or browser APIs (no `process`, `require`, `fs`, `fetch` or timers): reach files, commands and the network through tools.\nBefore first use, `return await api(...)` shows APIs: a namespace (signatures, or its tool names when it is large), tools by name (with their whole documentation), or `{ query: \"what you want to do\", namespace? }` to search. Ask for everything you need in one call; \"…\" marks text cut short.\nAlso: `console.log()`, `image(dataUrlOrImageBlock)`, `exit()`, `store(key, value)`/`load(key)` across calls, an optional first line `// @options: {\"max_output_tokens\": 10000, \"timeout_ms\": 60000}`.\n`models`: classifiers and image generation, described in the same file. When a script does not work as described: /preset/node_modules/@earendil-works/pi-coding-agent/docs/codemode.md.",
      "format": {
        "type": "grammar",
        "syntax": "lark",
        "definition": "\nstart: options_source | plain_source\noptions_source: OPTIONS_LINE NEWLINE SOURCE\nplain_source: SOURCE\n\nOPTIONS_LINE: /[ \\t]*\\/\\/ @options:[^\\r\\n]*/\nNEWLINE: /\\r?\\n/\nSOURCE: /[\\s\\S]+/\n"
      }
    }
  ],
  "added": [
    {
      "type": "function",
      "name": "web_search",
      "description": "Search the web for sources or answers. Full results are stored for get_search_content by responseId. Prefer 2-4 varied queries.\n\nCodemode: `tools.web_search(args)` resolves to `{ responseId, fetchId, queries }`.",
      "parameters": {
        "type": "object",
        "properties": {
          "queries": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "Preferred; up to 3 run at once; vary the angle"
          },
          "query": {
            "type": "string"
          },
          "objective": {
            "type": "string",
            "description": "Goal; Exa API, Parallel"
          },
          "numResults": {
            "type": "integer",
            "minimum": 1,
            "maximum": 20,
            "description": "Default 5"
          },
          "includeContent": {
            "type": "boolean",
            "description": "Also fetch full page content"
          },
          "recencyFilter": {
            "type": "string",
            "enum": [
              "day",
              "week",
              "month",
              "year"
            ]
          },
          "domainFilter": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "Prefix - to exclude"
          },
          "category": {
            "type": "string",
            "description": "Exa only, e.g. news"
          },
          "model": {
            "type": "string",
            "description": "Model ID; needs provider openai, gemini, xai, mistral"
          },
          "provider": {
            "type": "string",
            "description": "auto, all, a name, or comma-separated names; omit for the configured default."
          },
          "workflow": {
            "type": "string",
            "enum": [
              "none",
              "summary-review",
              "auto-summary"
            ],
            "description": "Default none; summary-review opens the curator"
          },
          "proxy": {
            "type": "string",
            "description": "Proxy URL; omit by default; \"\" forces direct"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "source_check",
      "description": "Gather cited web passages about a claim for manual review.",
      "parameters": {
        "type": "object",
        "required": [
          "claim"
        ],
        "properties": {
          "claim": {
            "type": "string",
            "description": "Assertion to check"
          },
          "queries": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "Default: the claim"
          },
          "numResults": {
            "type": "integer",
            "minimum": 1,
            "maximum": 20,
            "description": "Default 5"
          },
          "fetchContent": {
            "type": "boolean",
            "description": "Fetch top 5 pages for exact passages"
          },
          "recencyFilter": {
            "type": "string",
            "enum": [
              "day",
              "week",
              "month",
              "year"
            ]
          },
          "domainFilter": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "Prefix - to exclude"
          },
          "provider": {
            "type": "string",
            "description": "auto, all, a name, or comma-separated names; omit for the configured default."
          },
          "proxy": {
            "type": "string",
            "description": "Proxy URL; omit by default; \"\" forces direct"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "fetch_content",
      "description": "Fetch web pages, PDFs, GitHub repos, images, YouTube and local video, as the mode allows. Full content is stored for retrieval with get_search_content.\n\nCodemode: `tools.fetch_content(args)` resolves to `{ responseId, urls }`.",
      "parameters": {
        "type": "object",
        "properties": {
          "url": {
            "type": "string"
          },
          "urls": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "forceClone": {
            "type": "boolean",
            "description": "Clone GitHub repos over the size limit"
          },
          "prompt": {
            "type": "string",
            "description": "Question for video analysis or answer mode"
          },
          "mode": {
            "type": "string",
            "enum": [
              "readable",
              "raw",
              "answer"
            ],
            "description": "readable (default): main text as markdown; raw: exact text body, direct HTTP only; no video or clone options; answer: answer a prompt from fetched content only; no auth."
          },
          "answerModel": {
            "type": "string",
            "description": "provider/model-id for answer mode"
          },
          "timestamp": {
            "type": "string",
            "description": "Video frame time ('1:23:45') or range ('23:41-25:00'); needs ffmpeg"
          },
          "frames": {
            "type": "integer",
            "minimum": 1,
            "maximum": 12,
            "description": "Frames over a range, 5s apart from one time, or over the video"
          },
          "model": {
            "type": "string",
            "description": "Gemini model for video analysis"
          },
          "auth": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "boolean"
              }
            ],
            "description": "authFetch profile name, or true for the only one"
          },
          "proxy": {
            "type": "string",
            "description": "Proxy URL; omit by default; \"\" forces direct"
          },
          "redirects": {
            "type": "string",
            "enum": [
              "same-origin"
            ],
            "description": "Refuse cross-origin redirects"
          }
        }
      },
      "strict": false
    },
    {
      "type": "function",
      "name": "get_search_content",
      "description": "Page through or search stored content from web_search, source_check, or fetch_content by responseId.",
      "parameters": {
        "type": "object",
        "required": [
          "responseId"
        ],
        "properties": {
          "responseId": {
            "type": "string"
          },
          "query": {
            "type": "string"
          },
          "queryIndex": {
            "type": "integer",
            "minimum": 0
          },
          "url": {
            "type": "string"
          },
          "urlIndex": {
            "type": "integer",
            "minimum": 0
          },
          "offset": {
            "type": "integer",
            "minimum": 0
          },
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 30000,
            "description": "Characters to return (max 30000)"
          },
          "findText": {
            "anyOf": [
              {
                "type": "string",
                "minLength": 1,
                "maxLength": 500
              },
              {
                "type": "array",
                "items": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 500
                },
                "maxItems": 10
              }
            ],
            "description": "Find passages instead of paging"
          },
          "findMode": {
            "type": "string",
            "enum": [
              "exact",
              "case-insensitive",
              "fuzzy"
            ]
          }
        }
      },
      "strict": false
    }
  ]
}
```

</details>

## Matt 技能（按上游标记发现）

对照组 `native:matt` 把完全相同的 27 份文件直接交给 Pi。11 条可发现索引使首轮由 1,206 变成 2,242（+1,036），其余 16 项由上游标为仅手动。该差值只适用于本次归一化路径和无其他技能的对照组。默认包已有 council-mode，新增 Matt 索引实际增加 971。

所有命令都测过 `/skill:名称 probe`。最后一列是相对普通 `probe` 多出来的用户消息文本，含命令包装和实际附带的参考资料，与文件大小不能相加。后续读取未计入。全局或项目自带的其他技能仍由 Pi 管理。本仓库的 `preset-upstream` 只供手动审查，普通会话不加入它的索引。

| 技能 | 首轮 | SKILL.md | 命令增量 |
| :--- | ---: | ---: | ---: |
| [ask-matt](../../skills-store/mattpocock/ask-matt/SKILL.md) · 技能选路 | 0 | 2997 | 3011 |
| [code-review](../../skills-store/mattpocock/code-review/SKILL.md) · 变更审查 | 141 | 1514 | 1457 |
| [codebase-design](../../skills-store/mattpocock/codebase-design/SKILL.md) · 模块设计 | 101 | 1349 | 1334 |
| [diagnosing-bugs](../../skills-store/mattpocock/diagnosing-bugs/SKILL.md) · 故障诊断 | 91 | 2034 | 2042 |
| [domain-modeling](../../skills-store/mattpocock/domain-modeling/SKILL.md) · 领域建模 | 80 | 867 | 874 |
| [grill-me](../../skills-store/mattpocock/grill-me/SKILL.md) · 需求访谈 | 0 | 36 | 496 |
| [grill-with-docs](../../skills-store/mattpocock/grill-with-docs/SKILL.md) · 结合文档访谈 | 0 | 60 | 1394 |
| [grilling](../../skills-store/mattpocock/grilling/SKILL.md) · 访谈方法 | 83 | 405 | 408 |
| [handoff](../../skills-store/mattpocock/handoff/SKILL.md) · 写交接材料 | 0 | 243 | 266 |
| [implement](../../skills-store/mattpocock/implement/SKILL.md) · 按计划实现 | 0 | 151 | 189 |
| [implement-spec](../../skills-store/mattpocock/implement-spec/SKILL.md) · 按规格实现 | 0 | 632 | 671 |
| [improve-codebase-architecture](../../skills-store/mattpocock/improve-codebase-architecture/SKILL.md) · 架构改进 | 0 | 1343 | 2703 |
| [pr](../../skills-store/mattpocock/pr/SKILL.md) · PR 正文 | 50 | 979 | 954 |
| [prototype](../../skills-store/mattpocock/prototype/SKILL.md) · 验证性原型 | 81 | 577 | 576 |
| [research](../../skills-store/mattpocock/research/SKILL.md) · 调查取证 | 91 | 177 | 166 |
| [retro](../../skills-store/mattpocock/retro/SKILL.md) · 开发复盘 | 0 | 955 | 999 |
| [setup-matt-pocock-skills](../../skills-store/mattpocock/setup-matt-pocock-skills/SKILL.md) · 配置工程技能 | 0 | 1881 | 1885 |
| [tdd](../../skills-store/mattpocock/tdd/SKILL.md) · 测试驱动 | 78 | 833 | 864 |
| [teach](../../skills-store/mattpocock/teach/SKILL.md) · 概念教学 | 0 | 2006 | 2008 |
| [to-questionnaire](../../skills-store/mattpocock/to-questionnaire/SKILL.md) · 生成问卷 | 0 | 632 | 645 |
| [to-spec](../../skills-store/mattpocock/to-spec/SKILL.md) · 整理规格 | 0 | 632 | 632 |
| [to-tickets](../../skills-store/mattpocock/to-tickets/SKILL.md) · 拆分工单 | 0 | 1262 | 1242 |
| [triage](../../skills-store/mattpocock/triage/SKILL.md) · 问题分诊 | 0 | 1557 | 2905 |
| [wait-what](../../skills-store/mattpocock/wait-what/SKILL.md) · 换个方式解释 | 0 | 102 | 119 |
| [wayfinder](../../skills-store/mattpocock/wayfinder/SKILL.md) · 跨会话规划 | 0 | 2836 | 4171 |
| [wizard](../../skills-store/mattpocock/wizard/SKILL.md) · 交互脚本 | 102 | 957 | 937 |
| [writing-for-agents](../../skills-store/mattpocock/writing-for-agents/SKILL.md) · 为 Agent 写文档 | 73 | 2349 | 2368 |

**仅调用时**：[适配层](../../src/matt-skills.ts) 为 grill-me 附带 grilling，为 grill-with-docs、wayfinder、triage 和 improve-codebase-architecture 附带 grilling 和 domain-modeling。附带参考资料前的原文：

```text
Pi has loaded these Skill references. Follow them only when the parent skill calls for them.
```

其他涉及 Skill tool 的调用按需解释引用方式（两个只做转发的 grill 命令不重复加此句）：

```text
For each Skill tool call, read ../<name>/SKILL.md relative to this skill when needed, unless already supplied.
```

这些提示不改变权限。依赖子代理等外部工具的上游流程仍需要相应环境，能展开命令不等于完成了整个流程。
