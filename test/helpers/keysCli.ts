/** @description Runs the `keys` command in-process for the unit and live tests. */
import { runKeys } from '../../src/bin/keys.js'

export type Env = Record<string, string | undefined>

/** @description Runs `keys` with `env`, capturing its exit code, stdout and stderr. */
export const runKeysCommand = async (argv: string[], env: Env, fetchImpl?: typeof fetch) => {
	const out: string[] = []
	const err: string[] = []
	const code = await runKeys(argv, {
		env,
		error: (l) => {
			err.push(l)
		},
		fetch: fetchImpl,
		log: (l) => {
			out.push(l)
		},
	})
	return { code, err: err.join('\n'), out: out.join('\n') }
}

/** @description The `NAME=value` lines `keys create` prints, as an environment. */
export const envLines = (out: string): Env =>
	Object.fromEntries(
		out
			.split('\n')
			.filter((line) => /^[A-Z_]+=/u.test(line))
			.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
	)
