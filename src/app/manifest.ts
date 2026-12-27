import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ClubLab - High Performance Sports Ecosystem',
    short_name: 'ClubLab',
    description: 'Plataforma de alto rendimiento deportivo, gestión de plantilla, entrenamientos y fisioterapia.',
    start_url: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
    background_color: '#0b0c0e',
    theme_color: '#0b0c0e',
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
    ],
  }
}
