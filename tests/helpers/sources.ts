import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Every file under a folder, as paths. */
export function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? sourceFiles(path) : [path];
	});
}
