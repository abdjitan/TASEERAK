import JoinSupplier from '@/components/public/JoinSupplier'

// link preview for suppliers (WhatsApp, X, LinkedIn): its own title, text and 1200×630 picture,
// so a shared taseerak.com/join does not show the buyer card from the root layout (owner 2026-12-10)
const TITLE = 'انضم إلى تسعيرك كمورد'
const DESC = 'طلبات تسعير مواد البناء تصلك مباشرة، وتسعّر كل مادة من جوالك أو من الموقع. التسجيل مجاني خلال الإطلاق.'

export const metadata = {
  title: 'انضم كمورد | تسعيرك',
  description: 'محل أو شركة أو وسيط تسعير؟ انضم إلى تسعيرك، وتصلك طلبات تسعير مواد البناء من مشترين قريبين منك، مجاناً خلال الإطلاق.',
  openGraph: {
    type: 'website', locale: 'ar_SA', siteName: 'تسعيرك', url: '/join',
    title: TITLE, description: DESC,
    images: [{ url: '/og-join.jpg', width: 1200, height: 630, alt: 'تسعيرك: دعوة للموردين بالعربية والإنجليزية والأردية' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESC, images: ['/og-join.jpg'] },
}

export default function JoinPage() {
  return <JoinSupplier />
}
