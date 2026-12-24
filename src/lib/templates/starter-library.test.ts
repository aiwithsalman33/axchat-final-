import { describe, expect, it } from 'vitest';

import {
  extractVariableIndices,
  validateBody,
  validateButtons,
  validateFooter,
  validateTemplateName,
} from '@/lib/whatsapp/template-validators';

import { STARTER_TEMPLATES } from './starter-library';

describe('starter template library', () => {
  it('has unique ids and names', () => {
    expect(new Set(STARTER_TEMPLATES.map((t) => t.id)).size).toBe(STARTER_TEMPLATES.length);
    expect(new Set(STARTER_TEMPLATES.map((t) => t.name)).size).toBe(STARTER_TEMPLATES.length);
  });

  it.each(STARTER_TEMPLATES.map((t) => [t.id, t] as const))('%s passes Meta validation', (_, tpl) => {
    expect(() => validateTemplateName(tpl.name)).not.toThrow();
    expect(() => validateBody(tpl.body)).not.toThrow();
    expect(() => validateFooter(tpl.footer)).not.toThrow();
    expect(() => validateButtons(tpl.buttons)).not.toThrow();
    expect(tpl.samples).toHaveLength(new Set(extractVariableIndices(tpl.body)).size);
  });
});
