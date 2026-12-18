import { BadRequestException } from '@nestjs/common';
import { EmailContent, emailContentSchema, emailFonts } from '@ems/shared';
import sanitizeHtml from 'sanitize-html';
import { EmailDefinition, EmailValues, sampleFields } from './email-catalog';

const color = /^(?:#[0-9a-f]{3,8}|rgba?\([\d., %]+\))$/i;
const linkFields = ['resetLink', 'markingLink'];
const privateFields = [...linkFields, 'temporaryPassword'];

function escapeHtml(text: string) {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function substitute(
  text: string,
  definition: EmailDefinition,
  resolve: (key: keyof EmailValues) => string,
) {
  const token = /{{(\w+)}}/g;
  if (/[{}]{2}/.test(text.replace(token, ''))) {
    throw new BadRequestException(
      'A personalization field is incomplete. Insert the entire field with the same formatting.',
    );
  }
  return text.replace(token, (_, key: keyof EmailValues) => {
    if (!definition.fields.includes(key))
      throw new BadRequestException(`Unknown personalization field: ${key}.`);
    return resolve(key);
  });
}

// Only text nodes and entire action-link destinations can receive recipient data.
function processContent(
  input: EmailContent,
  definition: EmailDefinition,
  values?: EmailValues,
): EmailContent {
  const seen = new Set<string>();
  const value = (key: keyof EmailValues) => {
    if (!values) return `{{${key}}}`;
    if (values[key] == null) throw new Error(`Missing email field: ${key}`);
    return values[key];
  };
  const subject = substitute(input.subject, definition, (key) => {
    if (privateFields.includes(key))
      throw new BadRequestException('Use confidential fields in the body only.');
    return value(key).replace(/[\r\n]/g, ' ');
  });
  let hasText = false;
  const body = sanitizeHtml(input.body, {
    allowedTags: [
      'p',
      'br',
      'h1',
      'h2',
      'h3',
      'strong',
      'b',
      'em',
      'i',
      's',
      'u',
      'a',
      'ul',
      'ol',
      'li',
      'hr',
      'blockquote',
      'span',
      'img',
    ],
    allowedAttributes: {
      p: ['style'],
      h1: ['style'],
      h2: ['style'],
      h3: ['style'],
      span: ['style'],
      a: ['href'],
      img: ['src', 'alt'],
      ol: ['start'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['https'] },
    allowProtocolRelative: false,
    allowedStyles: {
      '*': {
        color: [color],
        'background-color': [color],
        'font-size': [/^(?:[89]|[1-6]\d|7[0-2])px$/],
        'font-family': [
          new RegExp('^(?:' + emailFonts.join('|') + '|["\']Courier New["\'])$', 'i'),
        ],
        'text-align': [/^(left|right|center|justify)$/],
      },
    },
    transformTags: {
      '*': (tagName, attrs) => {
        const attribs = { ...attrs };
        for (const [name, raw] of Object.entries(attribs)) {
          if (!/[{}]/.test(raw)) continue;
          if (
            tagName !== 'a' ||
            name !== 'href' ||
            !linkFields.some((key) => raw === `{{${key}}}`)
          ) {
            throw new BadRequestException(
              'Use a complete action-link field as the link address. Other attributes cannot contain fields.',
            );
          }
          attribs.href = substitute(raw, definition, (key) => {
            seen.add(key);
            return value(key);
          });
        }
        if (tagName === 'a' && attribs.href && !/^(https?:\/\/|mailto:|{{)/i.test(attribs.href)) {
          throw new BadRequestException('Enter an absolute web or email address for the link.');
        }
        if (tagName === 'img' && !/^https:\/\//i.test(attribs.src || '')) {
          throw new BadRequestException('Enter an HTTPS image address.');
        }
        return { tagName, attribs };
      },
    },
    textFilter: (text) => {
      if (text.replace(/&nbsp;|\s/g, '')) hasText = true;
      return substitute(text, definition, (key) => {
        if (!linkFields.includes(key)) seen.add(key);
        return escapeHtml(value(key));
      });
    },
  });
  if (!hasText) throw new BadRequestException('Enter some text in the email body.');
  for (const key of definition.requiredFields) {
    if (!seen.has(key))
      throw new BadRequestException(
        linkFields.includes(key)
          ? `Add a link with {{${key}}} as its address.`
          : `Include {{${key}}} in the email body.`,
      );
  }
  return { subject, body, appearance: input.appearance };
}

export function validateContent(input: unknown, definition: EmailDefinition) {
  const parsed = emailContentSchema.safeParse(input);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues[0].message);
  return processContent(parsed.data, definition);
}

export function renderEmail(
  content: EmailContent,
  definition: EmailDefinition,
  values: EmailValues = sampleFields,
) {
  const { subject, body, appearance: a } = processContent(content, definition, values);
  // Inline layout and link styles also work in clients that strip the head.
  const styled = body
    .replace(/<a /g, `<a style="color:${a.accent};text-decoration:underline" `)
    .replace(/<img /g, '<img style="max-width:100%;height:auto" ');
  const htmlContent = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:${a.background}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${a.background}"><tr><td align="center" style="padding:20px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:${a.width}px;background:${a.surface};border-top:4px solid ${a.accent}"><tr><td style="padding:${a.padding}px;font:16px/1.55 '${a.font}',sans-serif;color:${a.text};overflow-wrap:anywhere">${styled}</td></tr></table></td></tr></table></body></html>`;
  return { subject, htmlContent };
}
