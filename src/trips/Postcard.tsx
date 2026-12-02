import { countryImage, countryName } from './countries'
import { useT } from '../i18n/Language'

export function Postcard({ code }: { code: string }) {
  const { language } = useT()
  const image = countryImage(code)
  const name = countryName(code, language)
  return <div className="postcard">
    {image ? <img src={image} alt={name} /> : <>
      <DefaultPostcard />
      <strong className="postcard-country">{name}</strong>
    </>}
    <span className="barcode" aria-hidden="true" />
  </div>
}

function DefaultPostcard() {
  return <svg className="postcard-art" viewBox="0 0 150 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path fill="#b8dfd3" d="M0 0h150v200H0z" />
    <circle cx="49" cy="46" r="24" fill="#ffdf7c" />
    <path fill="#fff8df" d="M14 66c-9-12 8-21 15-13 6-12 21-9 23 2 16-4 24 12 8 14H22zM100 56c-10-8 3-16 10-12 4-9 16-6 17 2 11-1 16 9 5 12h-23z" />
    <path fill="#87b5a5" d="M0 155q34-28 67-12t83-20v77H0z" />
    <path d="M-5 161c77 13 99-47 54-50-46-4-48 57 15 65 25 3 51-14 61-37"
      fill="none" stroke="#275a4f" strokeWidth="2.5" strokeDasharray="2 6" strokeLinecap="round" />
    <path d="m86 31 26-9-8 26-5-12zm13 5 13-14" fill="#fff8df" stroke="#275a4f" strokeWidth="2" strokeLinejoin="round" />
    <path fill="#f3a690" stroke="#275a4f" strokeWidth="2" d="M134 126c0 7-9 15-9 15s-9-8-9-15a9 9 0 1 1 18 0z" />
    <circle cx="125" cy="126" r="3" fill="#fff8df" />
  </svg>
}
