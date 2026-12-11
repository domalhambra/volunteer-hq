<script lang="ts">
	import { PRIORITY_BADGE } from '../schedule/priorities';
</script>

<span class="priority-badge"><span aria-hidden="true">★</span> {PRIORITY_BADGE}</span>

<style>
	.priority-badge {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		align-self: flex-start;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		background: var(--limonite-fill);
		color: var(--on-fill);
		font-size: var(--fs-body);
		font-weight: 700;
		line-height: var(--lh-tight);
	}
	@media (prefers-contrast: more), (forced-colors: active), print {
		.priority-badge {
			background: var(--surface-raised);
			color: var(--text-strong);
			border-color: var(--text-strong);
		}
	}
</style>
