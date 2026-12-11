import path from 'path'
import { fileURLToPath } from 'url'
import type { CollectionConfig } from 'payload'
import { staff, anyone, admins } from '../access/roles'
import { L } from '../i18n/config'

const dirname = path.dirname(fileURLToPath(import.meta.url))
export const MEDIA_DIR = process.env.MEDIA_DIR || path.resolve(dirname, '../../media')

/** Public images: listing photos, floor plans, staff photos, logos. */
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: L('Bild', 'Image'), plural: L('Bilder & Medien', 'Images & media') },
  admin: { group: L('Medien', 'Media') },
  access: { read: anyone, create: staff, update: staff, delete: admins },
  fields: [
    { name: 'alt', type: 'text', localized: true, label: L('Alternativtext', 'Alt text') },
    { name: 'caption', type: 'text', localized: true, label: L('Bildunterschrift', 'Caption') },
    {
      name: 'category',
      type: 'select',
      defaultValue: 'photo',
      label: L('Kategorie', 'Category'),
      options: [
        { value: 'photo', label: L('Foto', 'Photo') },
        { value: 'floorplan', label: L('Grundriss', 'Floor plan') },
        { value: 'map', label: L('Lageplan', 'Map') },
        { value: 'social', label: L('Social-Media-Bild', 'Social media image') },
        { value: 'other', label: L('Sonstiges', 'Other') },
      ],
    },
  ],
  upload: {
    staticDir: MEDIA_DIR,
    mimeTypes: ['image/*', 'application/pdf'],
    imageSizes: [
      { name: 'thumbnail', width: 400, height: 300, position: 'centre' },
      { name: 'card', width: 800, height: 600, position: 'centre' },
      { name: 'large', width: 1920, withoutEnlargement: true },
    ],
    adminThumbnail: 'thumbnail',
    focalPoint: true,
  },
}
