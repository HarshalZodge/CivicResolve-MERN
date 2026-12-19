import { Droplets, Lightbulb, TrafficCone } from 'lucide-react'

// Decorative axonometric drawing. Coordinates describe a fictional neighbourhood.
const blocks = [
 [292,122,57,57],[221,157,56,85],[363,157,55,35],[151,192,54,24],[292,192,56,119],
 [433,192,54,67],[81,227,53,42],[221,227,55,40],[363,227,54,83],[504,227,53,28],
 [151,262,55,65],[292,262,54,40],[433,262,56,32],[221,297,54,20],[363,297,54,50],[292,332,53,22]
]
export function District(){
 return <svg viewBox="0 -60 585 480" aria-hidden="true" className="district">
 <defs>
 <linearGradient id="roof" x2="1" y2="1"><stop stopColor="#5bbac0"/><stop offset="1" stopColor="#22496a"/></linearGradient>
 <linearGradient id="face" x2="0" y2="1"><stop stopColor="#225370"/><stop offset="1" stopColor="#0c223b"/></linearGradient>
 <pattern id="roads" width="142" height="71" patternUnits="userSpaceOnUse" y="14"><path d="M0 0L142 71M142 0L0 71" stroke="#346783" fill="none"/></pattern>
 </defs>
 <path d="M0 227L292 81L584 227L292 373Z" fill="url(#roads)" stroke="#427896"/>
 {blocks.map(([x,y,w,h],i)=><g key={i} transform={`translate(${x} ${y})`} stroke="#579bb5" strokeWidth=".7">
 <path d={`M-${w} 0v-${h}l${w} ${w/2}v${h}Z`} fill="url(#face)"/>
 <path d={`M${w} 0v-${h}l-${w} ${w/2}v${h}Z`} fill="#0a1b34"/>
 <path transform={`translate(0 -${h})`} d={`M-${w} 0L0 -${w/2}L${w} 0L0 ${w/2}Z`} fill="url(#roof)"/>
 {[-1,1].map(side=><g key={side} transform={`matrix(${side} -.5 0 1 0 ${w/2-h})`}>
 {Array.from({length:Math.floor(h/10)},(_,j)=><path key={j} d="M6 7H49" transform={`translate(0 ${j*10})`} strokeDasharray="5 4" strokeWidth="4" stroke={(j+i)%4===0?'#81fff0':'#4581a2'}/>)}
 </g>)}</g>)}
 <path d="M80 264L291 370L505 264" fill="none" stroke="#45ffdc" strokeDasharray="6 6" className="lane"/>
 {([TrafficCone,Droplets,Lightbulb]).map((Icon,i)=><g key={i} transform={`translate(${[151,292,433][i]} ${[143,25,67][i]})`} color={['#ffc776','#50efda','#b4bcff'][i]}>
 <path stroke="currentColor" d="M0 0V49"/><circle cy="49" r="4" fill="currentColor"/>
 <circle r="25" fill="#09182b" stroke="currentColor" strokeWidth="2"/><Icon x="-12" y="-12"/></g>)}
 </svg>
}
