/** Template registry shared by Worker /app and Node renderers. */
export const TEMPLATES = [
  {
    id: 'agenda',
    label: 'Agenda',
    description: "Today's events + weather",
    fields: [],
  },
  {
    id: 'month',
    label: 'Month',
    description: 'Month calendar + weather',
    fields: [],
  },
  {
    id: 'photos',
    label: 'Photos',
    description: 'Image from an album',
    fields: [
      { key: 'albumId', label: 'Album', type: 'album', required: true },
    ],
  },
  {
    id: 'text',
    label: 'Text',
    description: 'Title + body',
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'body', label: 'Body', type: 'textarea', required: false },
    ],
  },
];

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}
