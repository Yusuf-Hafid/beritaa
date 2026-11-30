/** Pembuat fungsi terjemahan UI. Aman dipakai di server maupun klien. */

export type Translator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/**
 * `messages` dipetakan dari teks sumber Bahasa Indonesia ke teks bahasa
 * target. Kunci yang belum diterjemahkan dikembalikan apa adanya.
 */
export function createTranslator(
  messages: Record<string, string>,
): Translator {
  return (key, values) => {
    const template = messages[key] ?? key;
    if (!values) return template;

    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      values[name] === undefined ? match : String(values[name]),
    );
  };
}
