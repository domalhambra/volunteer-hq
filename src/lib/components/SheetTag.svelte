<script lang="ts">
	import type { Tone } from '../schedule/sheets';

	// The flat sheet tag that follows a booking's status word (spec 8.1). It is a
	// status word, not a key, so it is never raised. The tone picks the wash and
	// ink: ready is success, set is azurite, ask is limonite, act is danger.
	let { words, tone }: { words: string; tone: Tone } = $props();
</script>

<span class="tag {tone}">{words}</span>

<style>
	.tag.ready {
		background: var(--success-wash);
		color: var(--success);
	}
	.tag.set {
		background: var(--azurite-wash);
		color: var(--link);
	}
	.tag.ask {
		background: var(--limonite-wash);
		color: var(--limonite-ink);
	}
	.tag.act {
		background: var(--danger-wash);
		color: var(--danger);
	}
	/* Act now is not told by color alone. */
	.tag.act::before {
		content: '! ';
	}
</style>
