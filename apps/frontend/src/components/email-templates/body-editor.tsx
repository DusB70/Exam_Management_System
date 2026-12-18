'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import ImageExtension from '@tiptap/extension-image';
import { TextStyleKit } from '@tiptap/extension-text-style';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { emailFonts, type EmailContent } from '@ems/shared';
import { useToast } from '@/hooks/use-toast';
import styles from './editor.module.css';

const actionFields: Record<string, string> = {
  markingLink: 'Open the marking sheet',
  resetLink: 'Reset my password',
};
const isActionUrl = (url: string) => Object.keys(actionFields).some((key) => url === `{{${key}}}`);
const extensions = [
  StarterKit.configure({
    code: false,
    codeBlock: false,
    trailingNode: false,
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      isAllowedUri: (url, ctx) => isActionUrl(url) || ctx.defaultValidate(url),
    },
  }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TextStyleKit.configure({ lineHeight: false }),
  ImageExtension,
];

interface Props {
  content: EmailContent;
  fields: string[];
  required: string[];
  disabled: boolean;
  onChange: (html: string) => void;
}

export default function BodyEditor({ content, fields, required, disabled, onChange }: Props) {
  const toast = useToast();
  const [insert, setInsert] = useState<'link' | 'image' | null>(null);
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content: content.body,
    editorProps: {
      attributes: {
        class: styles.document,
        role: 'textbox',
        'aria-label': 'Email body',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [disabled, editor]);
  useEffect(() => {
    if (editor && editor.getHTML() !== content.body)
      editor.commands.setContent(content.body, { emitUpdate: false });
  }, [editor, content.body]);
  if (!editor) return <p className="p-4 text-sm">Loading editor…</p>;
  const chain = () => editor.chain().focus();
  const tool = (name: string, Icon: LucideIcon, run: () => void, active?: boolean) => (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-pressed={active}
      className={styles.tool}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      <Icon size={16} />
    </button>
  );
  function openInsert(kind: 'link' | 'image') {
    if (!editor) return;
    if (kind === 'link') editor.commands.extendMarkRange('link');
    const { from, to } = editor.state.selection;
    setLabel(kind === 'link' ? editor.state.doc.textBetween(from, to) : '');
    setAddress(kind === 'link' ? editor.getAttributes('link').href || '' : '');
    setInsert(kind);
  }
  function insertItem() {
    if (!editor) return;
    const url = address.trim();
    const allowed = insert === 'image' ? /^https:\/\/\S+$/i : /^(?:https?:\/\/|mailto:)\S+$/i;
    if (
      !allowed.test(url) &&
      !(insert === 'link' && fields.some((key) => key in actionFields && url === `{{${key}}}`))
    ) {
      toast.error(
        insert === 'image'
          ? 'Enter an HTTPS image URL.'
          : 'Enter a web address, email link or available action-link field.',
      );
      return;
    }
    if (insert === 'image') chain().setImage({ src: url, alt: label }).run();
    else
      chain()
        .insertContent({
          type: 'text',
          text: label || url,
          marks: [{ type: 'link', attrs: { href: url } }],
        })
        .unsetMark('link')
        .run();
    setInsert(null);
  }
  const a = content.appearance;
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div
        className="space-y-1 border-b border-border bg-secondary/40 p-2"
        role="toolbar"
        aria-label="Email formatting"
      >
        <div className="flex flex-wrap items-center gap-1">
          <select
            aria-label="Paragraph style"
            className={styles.select}
            value={editor.getAttributes('heading').level || 0}
            onChange={(e) => {
              const level = Number(e.target.value) as 1 | 2 | 3;
              if (level) chain().setHeading({ level }).run();
              else chain().setParagraph().run();
            }}
          >
            <option value={0}>Paragraph</option>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                Heading {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Selection font"
            className={styles.select}
            value={editor.getAttributes('textStyle').fontFamily || ''}
            onChange={(e) =>
              e.target.value
                ? chain().setFontFamily(e.target.value).run()
                : chain().unsetFontFamily().run()
            }
          >
            <option value="">Default font</option>
            {emailFonts.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <select
            aria-label="Text size"
            className={styles.select}
            value={editor.getAttributes('textStyle').fontSize || ''}
            onChange={(e) =>
              e.target.value
                ? chain().setFontSize(e.target.value).run()
                : chain().unsetFontSize().run()
            }
          >
            <option value="">Size</option>
            {[10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64].map((n) => (
              <option key={n} value={n + 'px'}>
                {n} px
              </option>
            ))}
          </select>
          <select
            className={styles.select}
            aria-label="Insert body field"
            value=""
            onChange={(e) => {
              const key = e.target.value;
              const token = `{{${key}}}`;
              if (key in actionFields)
                chain()
                  .insertContent({
                    type: 'text',
                    text: actionFields[key],
                    marks: [{ type: 'link', attrs: { href: token } }],
                  })
                  .unsetMark('link')
                  .run();
              else chain().insertContent({ type: 'text', text: token }).run();
            }}
          >
            <option value="" disabled>
              Insert field
            </option>
            {fields.map((key) => (
              <option key={key} value={key}>
                {key}
                {required.includes(key) ? ' (required)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-0.5">
          {tool('Undo', Undo2, () => chain().undo().run())}
          {tool('Redo', Redo2, () => chain().redo().run())}
          {tool('Bold', Bold, () => chain().toggleBold().run(), editor.isActive('bold'))}
          {tool('Italic', Italic, () => chain().toggleItalic().run(), editor.isActive('italic'))}
          {tool(
            'Underline',
            Underline,
            () => chain().toggleUnderline().run(),
            editor.isActive('underline'),
          )}
          {tool(
            'Strikethrough',
            Strikethrough,
            () => chain().toggleStrike().run(),
            editor.isActive('strike'),
          )}
          <label className={styles.color}>
            Text
            <input
              aria-label="Text color"
              type="color"
              defaultValue={a.text}
              onChange={(e) => chain().setColor(e.target.value).run()}
            />
          </label>
          <label className={styles.color}>
            Highlight
            <input
              aria-label="Highlight color"
              type="color"
              defaultValue="#fff4ad"
              onChange={(e) => chain().setBackgroundColor(e.target.value).run()}
            />
          </label>
          {tool('Align left', AlignLeft, () => chain().setTextAlign('left').run())}
          {tool('Center', AlignCenter, () => chain().setTextAlign('center').run())}
          {tool('Align right', AlignRight, () => chain().setTextAlign('right').run())}
          {tool('Justify', AlignJustify, () => chain().setTextAlign('justify').run())}
          {tool(
            'Bulleted list',
            List,
            () => chain().toggleBulletList().run(),
            editor.isActive('bulletList'),
          )}
          {tool(
            'Numbered list',
            ListOrdered,
            () => chain().toggleOrderedList().run(),
            editor.isActive('orderedList'),
          )}
          {tool(
            'Quote',
            Quote,
            () => chain().toggleBlockquote().run(),
            editor.isActive('blockquote'),
          )}
          {tool('Insert divider', Minus, () => chain().setHorizontalRule().run())}
          {tool('Edit link', Link2, () => openInsert('link'), editor.isActive('link'))}
          {tool('Remove link', Unlink, () => chain().extendMarkRange('link').unsetLink().run())}
          {tool('Insert image', ImagePlus, () => openInsert('image'))}
          {tool('Clear formatting', Eraser, () => chain().unsetAllMarks().clearNodes().run())}
        </div>
      </div>
      {insert && (
        <div className="flex flex-wrap items-end gap-2 border-b bg-card p-3 text-sm">
          <label className="flex-1">
            {insert === 'image' ? 'Image URL' : 'Link address'}
            <input
              autoFocus
              className={styles.input}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label className="flex-1">
            {insert === 'image' ? 'Alternative text' : 'Link text'}
            <input
              className={styles.input}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <button type="button" className={styles.button} onClick={insertItem}>
            Apply
          </button>
          <button type="button" className={styles.button} onClick={() => setInsert(null)}>
            Cancel
          </button>
        </div>
      )}
      <div
        className="p-2 sm:p-4"
        style={{ backgroundColor: a.background, '--email-accent': a.accent } as CSSProperties}
      >
        <div
          className="mx-auto"
          style={{
            backgroundColor: a.surface,
            color: a.text,
            borderTop: '4px solid ' + a.accent,
            maxWidth: a.width,
            fontFamily: a.font,
            padding: a.padding,
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
