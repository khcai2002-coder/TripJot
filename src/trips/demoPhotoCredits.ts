const commons = (file: string) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replaceAll(' ', '_'))
const cc = (path: string) => 'https://creativecommons.org/' + path
const credit = (file: string, author: string, license: string, info: string) => ({
  source: commons(file), author, license, licenseUrl: cc(info),
})

export const demoPhotoCredits: Record<string, ReturnType<typeof credit>> = {
  lisbon: credit('Lisboa, Praça do Comércio.jpg', 'Koshelyev', 'CC BY-SA 3.0', 'licenses/by-sa/3.0/'),
  belem: credit('Portugal, Lisbon, Belem Tower (52593881361).jpg', 'Lark Ascending', 'PDM 1.0', 'publicdomain/mark/1.0/'),
  sintra: credit('View of the colourful Pena Palace - Sintra, Portugal. (54619157993).jpg', 'bvi4092', 'CC BY 4.0', 'licenses/by/4.0/'),
  obidos: credit('Obidos - Castelo de Óbidos.jpg', 'P. Hughes', 'CC BY 4.0', 'licenses/by/4.0/'),
  coimbra: credit('Paço das Escolas, Universidade de Coímbra.jpg', 'TurismoenPortugal', 'CC BY 2.0', 'licenses/by/2.0/'),
  aveiro: credit('Canal in Aveiro.jpg', 'Joseolgon', 'CC BY 4.0', 'licenses/by/4.0/'),
  porto: credit('Porto Ribeira.jpg', 'Paula Santos', 'CC BY-SA 3.0', 'licenses/by-sa/3.0/'),
}
