import { toast } from './toast.svelte.js';

/** Скопировать текст и показать, что именно скопировано. */
export async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // запасной путь: старый WebView или нет прав на clipboard
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(what ? `Скопировано: ${what}` : 'Скопировано', 'ok');
}
