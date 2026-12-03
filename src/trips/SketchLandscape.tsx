import { useId } from 'react'

const waves = [[9,24],[19,37],[7,46],[23,68],[13,77],[32,87],[80,34],[88,49],[79,59],[91,71],[9,63],[85,84]]
const patches = [[26,21,15,9],[66,18,15,9],[78,38,9,10],[57,35,16,9],[30,46,11,12],[58,61,16,13],[30,73,9,6],[68,81,16,7],[50,87,14,6]]
const trees = [[64,17],[46,14],[71,29],[67,48],[41,41],[26,54],[62,69],[71,71],[42,82],[54,92],[38,67]]
const landmarks = [[51,21,0],[63,32,1],[40,44,2],[61,57,0],[29,71,2],[43,86,1]]
const localLandmarks = [[37,25,2],[74,31,1],[67,70,0]]

export function SketchLandscape({ polygons, points, all, portuguese = false }: {
  polygons: readonly string[]; points: readonly [number, number][]; all: boolean; portuguese?: boolean
}) {
  const id = useId()
  const line = points.map(p => p.join(',')).join(' ')
  return <svg className="sketch-landscape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <clipPath id={id + '-land'}>{polygons.map((p, i) => <polygon points={p} key={i} />)}</clipPath>
      <pattern id={id + '-paper'} width="1.7" height="1.5" patternUnits="userSpaceOnUse">
        <circle cx=".3" cy=".4" r=".13" fill="#3d513b" opacity=".17" /><circle cx="1.15" cy="1" r=".11" fill="white" opacity=".8" />
      </pattern>
      <marker id={id + '-arrow'} markerWidth="6" markerHeight="6" refX="4.4" refY="3" orient="auto" viewBox="0 0 6 6">
        <path d="M.2.8 5.3 3 .2 5.2 1.7 3Z" fill="#fff7d9" stroke="#31533b" strokeWidth=".45" />
      </marker>
    </defs>
    <path d="M5 22Q14 9 29 14T52 7Q69 3 89 12l5 13-4 15 5 19-3 14 4 11-9 7-18 2-18 5-20-3L12 92 4 83l4-14-5-15 4-13Z" fill="#aee2ef" />
    <path d="M9 29Q20 17 35 20T63 13Q80 9 87 20l-4 19 7 14-9 21 5 10-17 4-25 4-23-5-10-9 4-12-8-14 5-12Z" fill="#83cde5" opacity=".65" />
    <g strokeLinecap="round" strokeLinejoin="round">
      {waves.map(([x,y], i) => <g key={i} transform={'translate('+x+' '+y+')'} fill="none">
        <path d="M0 0q1.3 1.2 2.5 0t2.5 0 2.5 0M1 2q1 .65 2 0t2 0" stroke="#f6fffb" strokeWidth=".55" />
        <path d="M.3 1.25q1 .8 2 0t2 0" stroke="#3e9bc3" strokeWidth=".36" />
      </g>)}
      {polygons.map((p,i) => <polygon points={p} key={i} className="route-country-shape" />)}
      <g clipPath={'url(#'+id+'-land)'}>
        {patches.map(([x,y,rx,ry], i) => <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill={['#9dc55e','#e0e994','#b2d16a'][i % 3]} transform={'rotate(-22 '+x+' '+y+')'} />)}
        <path d="M-8 78Q26 63 52 73T101 41M-3 37Q24 19 49 34T105 25M38 103Q56 85 53 65T70 31L78 -2" fill="none" stroke="#f8ecb2" strokeWidth="1" opacity=".8" />
        {trees.map(([x,y],i) => <g key={i} transform={'translate('+x+' '+y+')'} stroke="#385d38" strokeWidth=".36">
          <path d="M0 3v3" stroke="#785331" /><path d="M-1.6 3.8C-4 2-2.3.4-1.7.3-2-2 .9-2.6 1.3-.7c2 .5 2.1 3.7.7 4.2-.8.6-2.1.6-3.6.3Z" fill={i%2 ? '#75a952' : '#619755'} />
          <path d="M0 4V0m0 2 1-.8" fill="none" />
        </g>)}
        <rect width="100" height="100" fill={'url(#'+id+'-paper)'} />
      </g>
      <g transform={all ? 'translate(16 56)' : 'translate(15 67)'} stroke="#3f5350" strokeWidth=".44">
        <path d="M-4 3H5L3.2 5h-5z" fill="#eab46b" /><path d="M.3-5V3" /><path d="M0-4l-3.5 6H0m1.2-4.9L4.8 2H1.2" fill="#fff9df" />
      </g>
      {portuguese && (all ? landmarks : localLandmarks).map(([x,y,type],i) => <g key={i} transform={'translate('+x+' '+y+')'} stroke="#594330" strokeWidth=".4">
        <path d="M-6.5 3.5q4-2.2 13.5-.1l1 1.3H-7Z" fill="#89a754" />
        {type === 2 ? <><path d="M-5 3.3l2-3.4L1 0l4-1 1 3.6Z" fill="#bca17c"/><path d="M-1 2.1h2.5l-.45-6.3h-1.6Z" fill="#fff5cf" /><path d="m-1.2-4.2 1.5-1.85L2-4.2Z" fill="#e27651" /><path d="M-.3-3.2H1m-.9 3H1" /></> :
          <><path d="M-5.4 3.7v-4.9h3V-2h3.3v1.4h3.8v4.3Z" fill={type===1?'#f3d076':'#ffeda7'} /><path d="m-6-1.2 2.1-2 2.3 2m-2-.8L-.8-4.7 2-2m-1.3 1.5 2.2-2L5.6-.5" fill="#e98658" /><path d="M-4 .1v1m2-1v1M.2-.5v1m2.2-.2v1m1.5-1v1m-4.5 2v-1.8" /></>}
      </g>)}
      {points.length > 1 && <>
        <polyline className="sketch-route-shadow" points={line} />
        <polyline className="route-map-dashed" points={line} markerEnd={'url(#'+id+'-arrow)'} />
        {points.slice(1).map(([x,y], i) => {
          const [a,b] = points[i]
          const mx = a + (x-a)*.59, my = b + (y-b)*.59
          return Math.hypot(x-a,y-b) > 8 ? <path key={i} d={'M'+(mx-(x-a)*.02)+' '+(my-(y-b)*.02)+'L'+mx+' '+my}
            fill="none" stroke="transparent" markerEnd={'url(#'+id+'-arrow)'} /> : null
        })}
      </>}
      <g transform="translate(88 83)" stroke="#735843" strokeWidth=".36" fill="none">
        <circle r="4" fill="#fff5d7" /><path d="M0-6 1.3-1.3 6 0 1.3 1.3 0 6-1.3 1.3-6 0-1.3-1.3Z" /><path d="M0-6 0 0-1.3-1.3Z" fill="#735843" />
        <text x="0" y="-7" fill="#624940" textAnchor="middle" stroke="none" fontSize="2.7" fontStyle="italic">N</text>
      </g>
    </g>
    <rect width="100" height="100" fill={'url(#'+id+'-paper)'} opacity=".4" />
  </svg>
}
