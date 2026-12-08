// src/shell.ts
/**
 * pi-preset: which shell runs a `command` spawn.
 *
 * Upstream spawned `bash -c <command>` through a PATH lookup, which ignored
 * `shellPath` from settings.json and, on Windows with WSL enabled, picked
 * C:\Windows\System32\bash.exe (the WSL launcher) ahead of Git Bash. Detached
 * with its output redirected to a file, that launcher exits 1 with an empty
 * log, so every bash / bash_bg / monitor call returned "(no output yet)".
 *
 * Resolution is pi's own getShellConfig (the one its built-in bash tool uses):
 * the configured shellPath, then Git Bash in its known Windows locations, then
 * bash on PATH. A legacy WSL launcher is only ever used as a last resort, and
 * then with the command written to stdin (commandTransport "stdin").
 *
 * pi 1.8 added a third transport: Windows Git Bash takes the command in an
 * environment variable (commandTransport "env").
 */

import * as piCodingAgent from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const { getShellConfig } = piCodingAgent;

/**
 * The variable pi expects the command in for `commandTransport: "env"` (pi 1.8+).
 * Read off the module rather than named at import time: a named import of a
 * symbol an older host lacks fails the whole extension at load, and the name is
 * only needed when a host reports the "env" transport. Undefined before 1.8,
 * which has no such transport.
 */
export const SHELL_COMMAND_ENV_VAR = (piCodingAgent as { SHELL_COMMAND_ENV_VAR?: string }).SHELL_COMMAND_ENV_VAR;

/** The subset of pi's ShellConfig this module relies on. */
export interface ShellConfigLike {
    shell: string;
    args: string[];
    commandTransport?: "argv" | "stdin" | "env";
}

export type ShellResolver = (customShellPath?: string) => ShellConfigLike;

/** How to launch one command: binary, argv, and where the command text rides. */
export interface ShellInvocation {
    bin: string;
    args: string[];
    /** Set when the command travels on stdin (commandTransport "stdin"). */
    stdin?: string;
    /** Set when the command travels in an environment variable (commandTransport "env"). */
    env?: Record<string, string>;
}

export function resolveShellInvocation(
    command: string,
    shellPath?: string,
    resolve: ShellResolver = getShellConfig
): ShellInvocation {
    const config = resolve(shellPath || undefined);
    if (config.commandTransport === "stdin") {
        return { bin: config.shell, args: [...config.args], stdin: command };
    }
    if (config.commandTransport === "env") {
        // pi 1.8 wraps Windows Git Bash as
        //   bash -c ': "${PI_BASH_COMMAND?pi: the command was not passed in
        //   PI_BASH_COMMAND}"; eval -- "unset PI_BASH_COMMAND; $PI_BASH_COMMAND"'
        // because Cygwin truncates a quoted command line past about 8KB, and puts
        // the command in that variable instead. Appending the command to the
        // wrapper's args leaves the variable unset and the wrapper fails before
        // anything runs with "the command was not passed in PI_BASH_COMMAND",
        // which the command text becomes the $0 of; do not move this back to argv.
        if (!SHELL_COMMAND_ENV_VAR) {
            throw new Error('pi reports commandTransport "env" but exports no variable name for it');
        }
        return { bin: config.shell, args: [...config.args], env: { [SHELL_COMMAND_ENV_VAR]: command } };
    }
    return { bin: config.shell, args: [...config.args, command] };
}

/**
 * The session's effective shellPath: pi merges the project .pi/settings.json
 * over the global ~/.pi/agent/settings.json. Read on every call so a changed
 * setting applies without reloading. Undefined when unset or unavailable
 * (older pi, test doubles).
 */
export function sessionShellPath(pi: Pick<ExtensionAPI, "getSettings"> | undefined): string | undefined {
    try {
        const value = pi?.getSettings?.()?.shellPath;
        return typeof value === "string" && value.trim() ? value : undefined;
    } catch {
        return undefined;
    }
}
