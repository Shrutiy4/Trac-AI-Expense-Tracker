import daisyui from 'daisyui';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [daisyui],
  daisyui: {
    themes: [{
      trac: {
        primary: '#B6FF3B',
        'primary-content': '#101419',
        secondary: '#7BCB2B',
        'secondary-content': '#080A0D',
        accent: '#7BCB2B',
        'accent-content': '#080A0D',
        neutral: '#151A20',
        'neutral-content': '#F4F7F2',
        'base-100': '#101419',
        'base-200': '#080A0D',
        'base-300': '#151A20',
        'base-content': '#F4F7F2',
        info: '#76B7E5',
        success: '#65E6A3',
        warning: '#F5B942',
        error: '#FF6B6B',
        '--rounded-box': '1rem',
        '--rounded-btn': '0.7rem',
        '--rounded-badge': '0.5rem',
        '--animation-btn': '0.15s',
        '--animation-input': '0.15s',
        '--btn-focus-scale': '0.98',
        '--border-btn': '1px',
        '--tab-border': '1px',
        '--tab-radius': '0.6rem',
      },
    }, {
      autumn: {
        primary: '#4F6F1C',
        'primary-content': '#FFFFFF',
        secondary: '#53634A',
        'secondary-content': '#FFFFFF',
        accent: '#6A8E2D',
        'accent-content': '#FFFFFF',
        neutral: '#273126',
        'neutral-content': '#F8FAF5',
        'base-100': '#FFFFFF',
        'base-200': '#F4F6F1',
        'base-300': '#E2E7DE',
        'base-content': '#20271E',
        info: '#2874A6',
        success: '#207A4C',
        warning: '#926314',
        error: '#B42318',
        '--rounded-box': '1rem',
        '--rounded-btn': '0.7rem',
        '--rounded-badge': '0.5rem',
        '--animation-btn': '0.15s',
        '--animation-input': '0.15s',
        '--btn-focus-scale': '0.98',
        '--border-btn': '1px',
        '--tab-border': '1px',
        '--tab-radius': '0.6rem',
      },
    }],
  }
}

