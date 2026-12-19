import React from 'react';
import type { Preview } from '@storybook/react';
import '../src/styles/globals.css';

const preview: Preview = {
  globalTypes: {
    locale: {
      name: 'Locale',
      description: 'Idioma de interfaz (ES / PT)',
      defaultValue: 'es',
      toolbar: {
        icon: 'globe',
        items: [
          { value: 'es', title: 'Español (AR)' },
          { value: 'pt', title: 'Português (BR)' },
        ],
        dynamicTitle: true,
      },
    },
    auTheme: {
      name: 'Surface Theme',
      description: 'Tema claro clínico o superficie oscura de videoconsulta',
      defaultValue: 'light',
      toolbar: {
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light (Clinical)' },
          { value: 'dark', title: 'Dark (Video Call)' },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [
    (Story, context) => {
      const locale = context.globals.locale === 'pt' ? 'pt' : 'es';
      const theme = context.globals.auTheme === 'dark' ? 'dark' : 'light';
      return React.createElement(
        'div',
        {
          'data-au-theme': theme,
          lang: locale === 'pt' ? 'pt-BR' : 'es-AR',
          className:
            'bg-[var(--au-bg)] text-[var(--au-text-primary)] p-4 transition-colors motion-reduce:transition-none',
        },
        React.createElement(Story),
      );
    },
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: 'light',
      values: [
        { name: 'light', value: '#FFFFFF' },
        { name: 'surface', value: '#F8FBFF' },
        { name: 'dark', value: '#0F172A' },
      ],
    },
    viewport: {
      defaultViewport: 'responsive',
    },
    layout: 'centered',
  },
};

export default preview;
