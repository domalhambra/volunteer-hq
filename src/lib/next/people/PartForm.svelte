<script lang="ts">
	import type { TaskForm } from '../saves';
	let { form }: { form: TaskForm } = $props();
</script>

<!-- Draws TaskFormView once src/lib/next/forms/TaskFormView.svelte lands. -->
<div class="part-form" data-part-form={form.kind}></div>
