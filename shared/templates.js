/** Board templates. `dynamic` = content changes with time, so the hourly job redraws it. */
export const TEMPLATES = [
  {
    id: 'agenda',
    label: 'Today',
    blurb: "Today's events and the weather",
    dynamic: true,
    fields: [],
  },
  {
    id: 'month',
    label: 'Month',
    blurb: 'Big month calendar',
    dynamic: true,
    fields: [],
  },
  {
    id: 'countdown',
    label: 'Countdown',
    blurb: 'Days left to an exam or event',
    dynamic: true,
    fields: [
      { key: 'title', label: 'What are you counting to?', type: 'text', required: true, placeholder: 'Micro II Exam 2' },
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'note', label: 'Small note (optional)', type: 'text', placeholder: 'Chapters 12–20' },
    ],
  },
  {
    id: 'checklist',
    label: 'Checklist',
    blurb: 'A short list with boxes',
    dynamic: false,
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true, placeholder: 'Today' },
      {
        key: 'items',
        label: 'One item per line (start with x to tick it)',
        type: 'textarea',
        placeholder: 'Anki reviews\nx Pomodoro 1\nCall mom',
      },
    ],
  },
  {
    id: 'text',
    label: 'Note',
    blurb: 'A title and a few lines',
    dynamic: false,
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'body', label: 'Body', type: 'textarea' },
    ],
  },
  {
    id: 'photos',
    label: 'Photos',
    blurb: 'Rotating pictures from an album',
    dynamic: true,
    fields: [
      { key: 'albumId', label: 'Album', type: 'album', required: true },
      { key: 'caption', label: 'Caption (optional)', type: 'text' },
    ],
  },
];

export function getTemplate(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}
