'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { categories } from '@/data/categories';
import { ADMIN_COOKIE_NAME, verifyAdminToken } from '@/lib/auth';
import {
  createAdminClient,
  type AdminSupabaseClient,
} from '@/utils/supabase/server';
import { parseContent } from './article-content';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_CATEGORIES = new Set<string>(
  categories.map((category) => category.slug)
);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accepted MIME types mapped to the extension used in Supabase Storage. */
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
  'video/x-matroska': 'mkv',
};

type CreateArticleResult =
  | { success: true; slug: string }
  | { success: false; error: string };

export type ArticleMutationResult =
  | { success: true }
  | { success: false; error: string };

interface ArticleInput {
  title: string;
  excerpt: string;
  author: string;
  category: string;
  content: string;
  thumbnail: File | null;
}

function isSupportedMedia(type: string): boolean {
  // Hanya tipe yang ada di MIME_EXTENSIONS yang diizinkan. Ini menolak
  // image/svg+xml dan tipe lain yang tidak ada di daftar, meskipun browser
  // mengirimnya sebagai image/* atau video/*.
  return Object.prototype.hasOwnProperty.call(
    MIME_EXTENSIONS,
    type.toLowerCase(),
  );
}

function extensionFor(type: string): string {
  const known = MIME_EXTENSIONS[type.toLowerCase()];
  if (known) return known;

  const subtype = type.split('/')[1]?.toLowerCase() ?? '';
  return /^[a-z0-9-]+$/.test(subtype) ? subtype : 'bin';
}

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function readArticleInput(formData: FormData): ArticleInput {
  const thumbnail = formData.get('thumbnail');

  return {
    title: readText(formData, 'title'),
    excerpt: readText(formData, 'excerpt'),
    author: readText(formData, 'author'),
    category: readText(formData, 'category'),
    content: readText(formData, 'content'),
    thumbnail:
      thumbnail instanceof File && thumbnail.size > 0 ? thumbnail : null,
  };
}

/** Mengembalikan pesan error pertama, atau null bila seluruh input valid. */
function validateArticleInput(input: ArticleInput): string | null {
  if (input.title.length < 8 || input.title.length > 160) {
    return 'Judul harus terdiri dari 8–160 karakter.';
  }

  if (input.excerpt.length < 20 || input.excerpt.length > 320) {
    return 'Excerpt harus terdiri dari 20–320 karakter.';
  }

  if (input.author.length < 2 || input.author.length > 100) {
    return 'Nama penulis harus terdiri dari 2–100 karakter.';
  }

  if (!ALLOWED_CATEGORIES.has(input.category)) {
    return 'Pilih kategori berita yang valid.';
  }

  if (input.content.length < 40 || input.content.length > 20_000) {
    return 'Konten harus terdiri dari 40–20.000 karakter.';
  }

  return null;
}

function hasValidSignature(type: string, header: Uint8Array): boolean {
  const startsWith = (offset: number, bytes: number[]): boolean =>
    bytes.every((byte, index) => header[offset + index] === byte);
  const ascii = (offset: number, length: number): string =>
    String.fromCharCode(...header.slice(offset, offset + length));

  switch (type) {
    case 'image/jpeg':
      return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    case 'image/png':
      return startsWith(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/gif':
      return ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a';
    case 'image/webp':
      return (
        ascii(0, 4) === 'RIFF' &&
        ascii(8, 4) === 'WEBP' &&
        header.length >= 12
      );
    case 'image/avif':
      return (
        ascii(4, 4) === 'ftyp' &&
        (ascii(8, 4) === 'avif' ||
          ascii(8, 4) === 'avis' ||
          ascii(12, 4) === 'avif' ||
          ascii(12, 4) === 'avis')
      );
    case 'video/mp4':
    case 'video/quicktime':
      return ascii(4, 4) === 'ftyp';
    case 'video/webm':
    case 'video/x-matroska':
      return startsWith(0, [0x1a, 0x45, 0xdf, 0xa3]);
    case 'video/ogg':
      return ascii(0, 4) === 'OggS';
    default:
      return false;
  }
}

async function validateMedia(file: File): Promise<string | null> {
  if (!isSupportedMedia(file.type)) {
    return 'Format file harus gambar atau video.';
  }

  if (file.size > MAX_FILE_SIZE) {
    return 'Ukuran file maksimal 5 MB.';
  }

  // Baca hanya awal file agar upload normal tidak terbebani.
  const header = new Uint8Array(
    await file.slice(0, 64).arrayBuffer(),
  );

  if (!hasValidSignature(file.type.toLowerCase(), header)) {
    return 'Isi file tidak sesuai dengan format yang dipilih.';
  }

  return null;
}

async function getAdminSession() {
  const cookieStore = await cookies();

  return verifyAdminToken(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
}

function getSupabase():
  | { client: AdminSupabaseClient }
  | { error: string } {
  try {
    return { client: createAdminClient() };
  } catch (error) {
    console.error(
      '[articles] Supabase config error:',
      error instanceof Error ? error.message : 'unknown'
    );

    return {
      error:
        'Konfigurasi server belum lengkap. Tambahkan SUPABASE_SERVICE_ROLE_KEY.',
    };
  }
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function uploadMedia(
  supabase: AdminSupabaseClient,
  file: File,
  slug: string
): Promise<{ path: string; publicUrl: string } | { error: string }> {
  const storagePath = `${Date.now()}-${slug}.${extensionFor(file.type)}`;

  const { error: uploadError } = await supabase.storage
    .from('article-images')
    .upload(storagePath, await file.arrayBuffer(), {
      contentType: file.type,
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    console.error('[articles] storage upload failed:', uploadError.message);
    const bucketMissing = uploadError.message
      .toLowerCase()
      .includes('bucket not found');

    return {
      error: bucketMissing
        ? 'Bucket article-images belum tersedia. Buat bucket tersebut terlebih dahulu.'
        : 'Gagal mengunggah thumbnail. Silakan coba lagi.',
    };
  }

  const { data } = supabase.storage
    .from('article-images')
    .getPublicUrl(storagePath);

  return { path: storagePath, publicUrl: data.publicUrl };
}

export async function createArticleAction(
  formData: FormData
): Promise<CreateArticleResult> {
  const session = await getAdminSession();

  if (!session) {
    return {
      success: false,
      error: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
    };
  }

  const input = readArticleInput(formData);
  const validationError = validateArticleInput(input);

  if (validationError) {
    return { success: false, error: validationError };
  }

  if (!input.thumbnail) {
    return { success: false, error: 'Thumbnail wajib diunggah.' };
  }

  const mediaError = await validateMedia(input.thumbnail);

  if (mediaError) {
    return { success: false, error: mediaError };
  }

  const blocks = parseContent(input.content);

  if (blocks.length === 0) {
    return { success: false, error: 'Konten berita tidak boleh kosong.' };
  }

  const supabaseResult = getSupabase();

  if ('error' in supabaseResult) {
    return { success: false, error: supabaseResult.error };
  }

  const supabase = supabaseResult.client;
  const baseSlug = slugify(input.title) || `berita-${Date.now().toString(36)}`;
  let slug = baseSlug;

  const { data: existingArticle, error: slugError } = await supabase
    .from('articles')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  if (slugError) {
    console.error('[create-article] slug check failed:', slugError.message);
    return {
      success: false,
      error: 'Gagal memeriksa slug artikel. Silakan coba lagi.',
    };
  }

  if (existingArticle) {
    slug = `${baseSlug}-${Date.now().toString(36).slice(-5)}`;
  }

  const upload = await uploadMedia(supabase, input.thumbnail, slug);

  if ('error' in upload) {
    return { success: false, error: upload.error };
  }

  const { error: insertError } = await supabase.from('articles').insert({
    slug,
    title: input.title,
    excerpt: input.excerpt,
    content: blocks,
    category: input.category,
    author_name: input.author,
    source: 'editorial',
    published_at: new Date().toISOString(),
    thumbnail_url: upload.publicUrl,
    thumbnail_hint: `Ilustrasi: ${input.title}`,
    tags: [input.category],
    is_breaking: false,
    is_featured: false,
  });

  if (insertError) {
    await supabase.storage.from('article-images').remove([upload.path]);
    console.error('[create-article] insert failed:', insertError.message);

    if (insertError.code === '23505') {
      return {
        success: false,
        error: 'Slug artikel sudah dipakai. Ubah judul lalu coba lagi.',
      };
    }

    return {
      success: false,
      error: 'Gagal menyimpan berita. Silakan coba lagi.',
    };
  }

  revalidatePath('/');
  revalidatePath('/admin/dashboard/kelola');

  return { success: true, slug };
}

export async function updateArticleAction(
  id: string,
  formData: FormData
): Promise<ArticleMutationResult> {
  const session = await getAdminSession();

  if (!session) {
    return {
      success: false,
      error: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
    };
  }

  if (!UUID_PATTERN.test(id)) {
    return { success: false, error: 'ID berita tidak valid.' };
  }

  const input = readArticleInput(formData);
  const validationError = validateArticleInput(input);

  if (validationError) {
    return { success: false, error: validationError };
  }

  if (input.thumbnail) {
    const mediaError = await validateMedia(input.thumbnail);

    if (mediaError) {
      return { success: false, error: mediaError };
    }
  }

  const blocks = parseContent(input.content);

  if (blocks.length === 0) {
    return { success: false, error: 'Konten berita tidak boleh kosong.' };
  }

  const supabaseResult = getSupabase();

  if ('error' in supabaseResult) {
    return { success: false, error: supabaseResult.error };
  }

  const supabase = supabaseResult.client;

  const { data: existing, error: fetchError } = await supabase
    .from('articles')
    .select('id, slug, thumbnail_url')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    console.error('[update-article] load failed:', fetchError.message);
    return {
      success: false,
      error: 'Gagal memuat data berita. Silakan coba lagi.',
    };
  }

  if (!existing) {
    return {
      success: false,
      error: 'Berita tidak ditemukan. Mungkin sudah dihapus.',
    };
  }

  let thumbnailUrl = existing.thumbnail_url;
  let uploadedPath: string | null = null;

  if (input.thumbnail) {
    const upload = await uploadMedia(
      supabase,
      input.thumbnail,
      existing.slug ?? id
    );

    if ('error' in upload) {
      return { success: false, error: upload.error };
    }

    thumbnailUrl = upload.publicUrl;
    uploadedPath = upload.path;
  }

  const { error: updateError } = await supabase
    .from('articles')
    .update({
      title: input.title,
      excerpt: input.excerpt,
      content: blocks,
      category: input.category,
      author_name: input.author,
      thumbnail_url: thumbnailUrl,
    })
    .eq('id', id);

  if (updateError) {
    if (uploadedPath) {
      await supabase.storage.from('article-images').remove([uploadedPath]);
    }

    console.error('[update-article] update failed:', updateError.message);
    return {
      success: false,
      error: 'Gagal menyimpan perubahan. Silakan coba lagi.',
    };
  }

  revalidatePath('/admin/dashboard/kelola');
  revalidatePath(`/admin/dashboard/kelola/${id}`);

  return { success: true };
}

export async function deleteArticleAction(
  id: string
): Promise<ArticleMutationResult> {
  const session = await getAdminSession();

  if (!session) {
    return {
      success: false,
      error: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
    };
  }

  if (!UUID_PATTERN.test(id)) {
    return { success: false, error: 'ID berita tidak valid.' };
  }

  const supabaseResult = getSupabase();

  if ('error' in supabaseResult) {
    return { success: false, error: supabaseResult.error };
  }

  const supabase = supabaseResult.client;

  const { data: existing, error: fetchError } = await supabase
    .from('articles')
    .select('id')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    console.error('[delete-article] load failed:', fetchError.message);
    return {
      success: false,
      error: 'Gagal memeriksa data berita. Silakan coba lagi.',
    };
  }

  if (!existing) {
    return {
      success: false,
      error: 'Berita tidak ditemukan. Mungkin sudah dihapus.',
    };
  }

  const { error: deleteError } = await supabase
    .from('articles')
    .delete()
    .eq('id', id);

  if (deleteError) {
    console.error('[delete-article] delete failed:', deleteError.message);
    return {
      success: false,
      error: 'Gagal menghapus berita. Silakan coba lagi.',
    };
  }

  revalidatePath('/admin/dashboard/kelola');

  return { success: true };
}
