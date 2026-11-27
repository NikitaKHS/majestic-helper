<script>
  import Modal from '../modals/Modal.svelte';
  import Journal from './Journal.svelte';
  import Rp from './Rp.svelte';
  import Quiz from './Quiz.svelte';
  import Changes from './Changes.svelte';
  import { useApp } from '../../lib/context.js';

  const app = useApp();
  const VIEWS = { journal: Journal, rp: Rp, quiz: Quiz, changes: Changes };
  const View = $derived(VIEWS[app.tool.kind]);
</script>

<Modal id="tool" title={app.tool.title} wide onclose={() => app.closeModal()}>
  <View />
</Modal>
