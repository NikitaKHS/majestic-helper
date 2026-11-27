<script>
  // Отыгровки /me /do: клик по строке копирует её; свои строки сохраняются в настройках.
  import { useApp } from '../../lib/context.js';
  import { rpFor, rpForm } from '../../lib/logic/rp.js';
  import { copy } from '../../lib/clipboard.js';

  const app = useApp();
  const s = app.settings;
  let done = $state(new Set());

  /** Права задержанного (ПК 17 ч.3) — читаем из базы, а не вшиваем. */
  const miranda = $derived.by(() => {
    const pk17 = app.idx.items.find((i) => i.docId === 'pk' && i.num === '17');
    const p = pk17 && pk17.parts.find((x) => /^ч\. ?3$/.test(x.n));
    const m = p && /["“«]([^"”»]{40,})["”»]/.exec(p.t);
    return m ? m[1].trim() : '';
  });
  const groups = $derived(rpFor(app.faction && app.faction.id));
  // свои строки обновляются при следующем открытии — чтобы кнопки не прыгали во время ввода
  const own = String(s.rpOwn || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  function pick(t) {
    copy(t, 'отыгровка');
    done = new Set(done).add(t);
  }
</script>

{#snippet line(t)}
  <button class="rp-line" class:done={done.has(t)} title="Клик — скопировать" onclick={() => pick(t)}>{t}</button>
{/snippet}

<div class="rp-top">
  <span class="hint">Клик по строке — скопировано, вставь в чат игры (<kbd>Ctrl+V</kbd>). [В скобках] — допиши своё.</span>
  <label class="check"><input type="checkbox" bind:checked={s.rpFemale} /><span>Женский персонаж</span></label>
</div>
{#if miranda && (!app.faction || app.faction.proc)}
  <div class="rp-g"><h4>Права задержанного (ПК 17 ч.3) — говорить голосом</h4>{@render line(miranda)}</div>
{/if}
{#each groups as g, k (k)}
  <div class="rp-g"><h4>{g.title}</h4>{#each g.lines as l, k (k)}{@render line(rpForm(l, s.rpFemale))}{/each}</div>
{/each}
<div class="rp-g">
  <h4>Свои отыгровки</h4>
  {#each own as l, k (k)}{@render line(l)}{/each}
  <textarea class="ta" rows="3" spellcheck="false" bind:value={s.rpOwn} placeholder={'По одной в строке, например:\n/me поправил кобуру на поясе'}></textarea>
</div>
