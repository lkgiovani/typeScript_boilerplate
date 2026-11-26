const TEMPLATES_DIR = new URL('./templates/', import.meta.url);
const TEMPLATE_NAME = /^[a-z][a-z0-9_]*$/;
const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => HTML_ESCAPES[char] ?? char);
}

/** Renders `templates/<name>.html`, replacing `{{key}}` with the HTML-escaped value of `data[key]`. */
async function renderTemplate(name: string, data: Record<string, string>): Promise<string> {
  if (!TEMPLATE_NAME.test(name)) throw new Error(`invalid email template name "${name}"`);

  const file = Bun.file(new URL(`${name}.html`, TEMPLATES_DIR));
  if (!(await file.exists())) throw new Error(`email template "${name}" not found`);

  const source = await file.text();
  return source.replace(PLACEHOLDER, (_match, key: string) => {
    const value = data[key];
    if (value === undefined) throw new Error(`email template "${name}" needs "${key}"`);
    return escapeHtml(value);
  });
}

export { escapeHtml, renderTemplate };
