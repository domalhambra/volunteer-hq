<script lang="ts">
	import type { PageProps } from './$types';
	import TurnedOff from '../../../../lib/components/TurnedOff.svelte';
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>This link is turned off | {data.group}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<!-- G22: an old runner link either goes to the runner's scheduling link or shows the way back. -->
<TurnedOff off={data} />
