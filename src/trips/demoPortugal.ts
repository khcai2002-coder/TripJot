export type Localized = { zh: string; en: string }
export type Coordinate = readonly [longitude: number, latitude: number]
export type Stop = { time: string; name: Localized; coordinates: Coordinate }
export type DemoDay = {
  id: string
  region: Localized
  photoTitle: Localized
  pin: readonly [number, number]
  stops: readonly Stop[]
}

const label = (zh: string, en: string) => ({ zh, en })
const stop = (time: string, zh: string, en: string, longitude: number, latitude: number): Stop =>
  ({ time, name: label(zh, en), coordinates: [longitude, latitude] })

export const demoDays: readonly DemoDay[] = [
  { id: 'lisbon', region: label('里斯本老城', 'Old Lisbon'), photoTitle: label('商业广场', 'Praça do Comércio'),
    pin: [67, 300], stops: [
      stop('09:30', '商业广场', 'Praça do Comércio', -9.1365, 38.7079),
      stop('14:00', '阿尔法玛街区', 'Alfama', -9.1283, 38.7119),
    ] },
  { id: 'belem', region: label('贝伦河岸', 'Belém waterfront'), photoTitle: label('贝伦塔', 'Belém Tower'),
    pin: [199, 278], stops: [
      stop('10:00', '贝伦塔', 'Belém Tower', -9.2160, 38.6916),
      stop('13:30', '热罗尼莫斯修道院', 'Jerónimos Monastery', -9.2063, 38.6979),
    ] },
  { id: 'sintra', region: label('辛特拉', 'Sintra'), photoTitle: label('佩纳宫', 'Pena Palace'),
    pin: [65, 240], stops: [
      stop('10:00', '佩纳宫', 'Pena Palace', -9.3906, 38.7876),
      stop('14:30', '辛特拉老城', 'Sintra old town', -9.3902, 38.7975),
    ] },
  { id: 'obidos', region: label('奥比杜什', 'Óbidos'), photoTitle: label('奥比杜什城堡', 'Óbidos Castle'),
    pin: [205, 224], stops: [
      stop('10:30', '奥比杜什城堡', 'Óbidos Castle', -9.1569, 39.3632),
      stop('14:00', '城门与老街', 'Town gate and old streets', -9.1579, 39.3589),
    ] },
  { id: 'coimbra', region: label('科英布拉', 'Coimbra'), photoTitle: label('科英布拉大学', 'University of Coimbra'),
    pin: [237, 174], stops: [
      stop('10:00', '科英布拉大学', 'University of Coimbra', -8.4265, 40.2075),
      stop('15:00', '蒙德古河畔', 'Mondego riverfront', -8.4338, 40.2046),
    ] },
  { id: 'aveiro', region: label('阿威罗', 'Aveiro'), photoTitle: label('阿威罗运河', 'Aveiro canals'),
    pin: [84, 131], stops: [
      stop('10:30', '阿威罗运河', 'Aveiro canals', -8.6533, 40.6408),
      stop('15:30', '科斯塔诺瓦', 'Costa Nova', -8.7494, 40.6139),
    ] },
  { id: 'porto', region: label('波尔图', 'Porto'), photoTitle: label('里贝拉河岸', 'Ribeira waterfront'),
    pin: [205, 105], stops: [
      stop('10:00', '里贝拉河岸', 'Ribeira waterfront', -8.6131, 41.1408),
      stop('16:00', '路易一世大桥', 'Dom Luís I Bridge', -8.6094, 41.1399),
    ] },
]

export const packing = [
  { id: 'passport', name: label('检查护照', 'Check passports') },
  { id: 'hotel', name: label('保存住宿确认单', 'Save accommodation confirmations') },
  { id: 'tickets', name: label('确认景点门票', 'Confirm attraction tickets') },
  { id: 'battery', name: label('带上充电宝', 'Pack a power bank') },
] as const

export const demoBudget = [
  { name: label('住宿', 'Accommodation'), amount: 270 },
  { name: label('交通', 'Transport'), amount: 95 },
  { name: label('餐饮', 'Food'), amount: 145 },
  { name: label('门票及活动', 'Tickets and activities'), amount: 80 },
] as const
