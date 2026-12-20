'use client';

import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Code,
  FileCode2,
  Heading2,
  Heading3,
  Heading4,
  ImageIcon,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { uploadFile } from '@/lib/api/client';
import type { UploadedMedia } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ARTICLE_IMAGE_MAX_BYTES, IMAGE_TYPES, ARTICLE_TEXT_LIMITS } from '../article-form';
import { safeHref } from '../article-renderer';
import { ArticleImage, type ArticleImageAttrs } from './article-image';

/** Bare domains such as `example.com` are treated as https links. */
function linkHref(value: string): string | null {
  return safeHref(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
}

export function RichTextEditor({
  initialContent,
  disabled,
  onChange,
}: {
  initialContent: JSONContent;
  disabled?: boolean;
  onChange: (doc: JSONContent, text: string) => void;
}) {
  const t = useTranslations('articleEditor');
  const editor = useEditor({
    // Rendered only on the client; avoids hydration mismatches.
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          isAllowedUri: (url, ctx) => ctx.defaultValidate(url) && linkHref(url) !== null,
          shouldAutoLink: (url) => linkHref(url) !== null,
        },
      }),
      Placeholder.configure({ placeholder: t('bodyPlaceholder') }),
      ArticleImage,
    ],
    content: initialContent,
    editorProps: {
      attributes: { 'aria-label': t('bodyLabel'), role: 'textbox', 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON(), current.getText({ blockSeparator: '\n' })),
  });

  return (
    <div>
      {editor ? <Toolbar editor={editor} disabled={disabled} /> : <div className="h-12" />}
      <div className="article-prose mt-6">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

type ToolButton = {
  key: string;
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
};

function Toolbar({ editor, disabled }: { editor: Editor; disabled?: boolean }) {
  const t = useTranslations('articleEditor');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [link, setLink] = useState<{ href: string; error: string | null } | null>(null);
  const [image, setImage] = useState<ArticleImageAttrs | null>(null);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      paragraph: e.isActive('paragraph'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      h4: e.isActive('heading', { level: 4 }),
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      blockquote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      link: e.isActive('link'),
      image: e.isActive('image'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  function openLink() {
    const current = editor.getAttributes('link') as { href?: string };
    setLink({ href: current.href ?? '', error: null });
  }

  function applyLink() {
    if (!link) {
      return;
    }
    const value = link.href.trim();
    if (!value) {
      chain().extendMarkRange('link').unsetLink().run();
      setLink(null);
      return;
    }
    const href = linkHref(value);
    if (!href) {
      setLink({ ...link, error: t('linkInvalid') });
      return;
    }
    chain().extendMarkRange('link').setLink({ href }).run();
    setLink(null);
  }

  function openImageDetails() {
    setImage({ ...(editor.getAttributes('image') as ArticleImageAttrs) });
  }

  function applyImageDetails() {
    if (image) {
      chain().updateAttributes('image', {
        alt: image.alt.trim(),
        caption: image.caption.trim(),
        credit: image.credit.trim(),
      }).run();
    }
    setImage(null);
  }

  async function upload(file: File | undefined) {
    if (fileRef.current) {
      fileRef.current.value = '';
    }
    if (!file) {
      return;
    }
    if (!IMAGE_TYPES.includes(file.type)) {
      toast.error(t('imageType'));
      return;
    }
    if (file.size > ARTICLE_IMAGE_MAX_BYTES) {
      toast.error(t('imageTooLarge'));
      return;
    }
    setUploading(true);
    try {
      const media = await uploadFile<UploadedMedia>('/media?purpose=ARTICLE_IMAGE', file);
      const attrs = { assetId: media.id, alt: '', caption: '', credit: '' };
      chain().insertArticleImage(attrs).run();
      setImage(attrs);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setUploading(false);
    }
  }

  const groups: ToolButton[][] = [
    [
      { key: 'undo', icon: Undo2, label: t('undo'), disabled: !state.canUndo, run: () => chain().undo().run() },
      { key: 'redo', icon: Redo2, label: t('redo'), disabled: !state.canRedo, run: () => chain().redo().run() },
    ],
    [
      { key: 'p', icon: Pilcrow, label: t('paragraph'), active: state.paragraph, run: () => chain().setParagraph().run() },
      { key: 'h2', icon: Heading2, label: t('heading', { level: 2 }), active: state.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
      { key: 'h3', icon: Heading3, label: t('heading', { level: 3 }), active: state.h3, run: () => chain().toggleHeading({ level: 3 }).run() },
      { key: 'h4', icon: Heading4, label: t('heading', { level: 4 }), active: state.h4, run: () => chain().toggleHeading({ level: 4 }).run() },
    ],
    [
      { key: 'bold', icon: Bold, label: t('bold'), active: state.bold, run: () => chain().toggleBold().run() },
      { key: 'italic', icon: Italic, label: t('italic'), active: state.italic, run: () => chain().toggleItalic().run() },
      { key: 'underline', icon: Underline, label: t('underline'), active: state.underline, run: () => chain().toggleUnderline().run() },
      { key: 'strike', icon: Strikethrough, label: t('strike'), active: state.strike, run: () => chain().toggleStrike().run() },
      { key: 'code', icon: Code, label: t('inlineCode'), active: state.code, run: () => chain().toggleCode().run() },
      { key: 'link', icon: Link2, label: t('link'), active: state.link, run: openLink },
    ],
    [
      { key: 'ul', icon: List, label: t('bulletList'), active: state.bulletList, run: () => chain().toggleBulletList().run() },
      { key: 'ol', icon: ListOrdered, label: t('orderedList'), active: state.orderedList, run: () => chain().toggleOrderedList().run() },
      { key: 'quote', icon: Quote, label: t('blockquote'), active: state.blockquote, run: () => chain().toggleBlockquote().run() },
      { key: 'codeblock', icon: FileCode2, label: t('codeBlock'), active: state.codeBlock, run: () => chain().toggleCodeBlock().run() },
      { key: 'hr', icon: Minus, label: t('divider'), run: () => chain().setHorizontalRule().run() },
    ],
    [
      { key: 'image', icon: ImagePlus, label: t('insertImage'), disabled: uploading, run: () => fileRef.current?.click() },
      ...(state.image
        ? [{ key: 'image-details', icon: ImageIcon, label: t('imageDetails'), run: openImageDetails }]
        : []),
    ],
  ];

  return (
    <>
      <div
        role="toolbar"
        aria-label={t('toolbar')}
        className="sticky top-14 z-10 -mx-2 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface/95 p-1.5 shadow-xs backdrop-blur-sm"
      >
        {groups.map((group, index) => (
          <div key={index} className="flex items-center gap-0.5 border-border not-last:border-r not-last:pr-1">
            {group.map((tool) => (
              <button
                key={tool.key}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                aria-pressed={tool.active === undefined ? undefined : tool.active}
                disabled={disabled || tool.disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={tool.run}
                className={cn(
                  'grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
                  tool.active && 'bg-primary-soft text-primary',
                )}
              >
                {tool.key === 'image' && uploading ? <Spinner /> : <tool.icon className="size-4" aria-hidden />}
              </button>
            ))}
          </div>
        ))}
        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => void upload(event.target.files?.[0])}
        />
      </div>

      <Dialog
        open={link !== null}
        onOpenChange={(open) => !open && setLink(null)}
        title={t('linkTitle')}
        description={t('linkHint')}
        confirmLabel={t('linkApply')}
        cancelLabel={common('cancel')}
        keepOpen
        onConfirm={applyLink}
      >
        {link ? (
          <form
            className="mt-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              applyLink();
            }}
          >
            <FormField id="link-href" label={t('linkUrl')} error={link.error ?? undefined}>
              <Input
                id="link-href"
                type="url"
                inputMode="url"
                autoComplete="off"
                maxLength={2048}
                placeholder="https://"
                value={link.href}
                onChange={(event) => setLink({ href: event.target.value, error: null })}
              />
            </FormField>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={image !== null}
        onOpenChange={(open) => !open && setImage(null)}
        title={t('imageDetails')}
        description={t('imageDetailsHint')}
        confirmLabel={common('save')}
        cancelLabel={common('cancel')}
        onConfirm={applyImageDetails}
      >
        {image ? (
          <div className="mt-5 space-y-4">
            <FormField id="image-alt" label={t('imageAlt')} hint={t('imageAltHint')}>
              <Input
                id="image-alt"
                maxLength={ARTICLE_TEXT_LIMITS.imageAlt}
                value={image.alt}
                onChange={(event) => setImage({ ...image, alt: event.target.value })}
              />
            </FormField>
            <FormField id="image-caption" label={t('imageCaption')}>
              <Input
                id="image-caption"
                maxLength={ARTICLE_TEXT_LIMITS.imageCaption}
                value={image.caption}
                onChange={(event) => setImage({ ...image, caption: event.target.value })}
              />
            </FormField>
            <FormField id="image-credit" label={t('imageCredit')}>
              <Input
                id="image-credit"
                maxLength={ARTICLE_TEXT_LIMITS.imageCredit}
                value={image.credit}
                onChange={(event) => setImage({ ...image, credit: event.target.value })}
              />
            </FormField>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
