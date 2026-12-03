<script lang="ts">
	let { children } = $props();
</script>

<div class="public">
	{@render children()}
</div>

<style>
	.public :global(main) {
		max-width: 32rem;
		padding: 1.25rem 1rem 3rem;
		gap: 1rem;
	}
	.public :global(h1) {
		font-size: 1.75rem;
	}
	.public :global(.stack) {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.public :global(.row) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.public :global(.dark),
	.public :global(.ghost) {
		min-height: 48px;
		padding: 0 1.125rem;
		border-radius: 0.625rem;
		font: inherit;
		display: inline-flex;
		align-items: center;
		cursor: pointer;
		text-decoration: none;
	}
	.public :global(.dark) {
		border: 2px solid #16181d;
		background: #16181d;
		color: #fff;
		font-weight: 700;
	}
	.public :global(.ghost) {
		border: 1px solid #8a909c;
		background: #fff;
		color: #16181d;
	}
	.public :global(.choice) {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		padding: 0 0.875rem;
		border: 1px solid #8a909c;
		border-radius: 0.625rem;
		background: #fff;
		cursor: pointer;
	}
	.public :global(.choice:has(input:checked)) {
		border: 2px solid #1d4ed8;
		background: #e8eefb;
		font-weight: 700;
	}
	.public :global(.choice input) {
		width: 1.25rem;
		height: 1.25rem;
	}
	.public :global(fieldset) {
		border: 1px solid #d5d9e0;
		border-radius: 0.875rem;
		padding: 0.75rem 1rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.public :global(legend) {
		font-weight: 700;
	}
	.public :global(input[type='text']),
	.public :global(input[type='email']),
	.public :global(input[type='tel']),
	.public :global(textarea) {
		box-sizing: border-box;
		width: 100%;
		min-height: 3rem;
		padding: 0.5rem 0.875rem;
		border-radius: 0.625rem;
		border: 2px solid #16181d;
		font: inherit;
	}
	.public :global(label) {
		font-weight: 700;
	}
	.public :global(.hp) {
		position: absolute;
		left: -10000px;
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
</style>
