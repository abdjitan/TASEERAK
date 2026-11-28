import type { Metadata } from 'next'

// The page is a client component, so its title, description and canonical URL live here.
export const metadata: Metadata = {
  title: 'تواصل معنا | تسعيرك',
  description: 'اكتب رسالتك إلى فريق تسعيرك، وسنتواصل معك قريباً.',
  alternates: { canonical: '/contact' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
