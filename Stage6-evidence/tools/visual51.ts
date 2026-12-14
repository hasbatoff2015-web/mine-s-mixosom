import * as T from 'three'
import {PlayerVisual} from './src/rendering/player/PlayerVisual'
import {MinecraftSkinRegistry} from './src/rendering/player/MinecraftSkin'
import {PlayerSkinGeometryCache} from './src/rendering/player/PlayerSkinGeometry'
import {ItemVisualFactory} from './src/rendering/ItemVisualFactory'
import {DEFAULT_PLAYER_APPEARANCE} from './src/player/appearance/PlayerAppearance'
import {PlayerVisualAnimator} from './src/rendering/player/PlayerVisualAnimator'
import { PLAYER_MOVE_SPEED as pace } from './src/core/constants'
const S=new T.Scene(), R=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}), C=new T.OrthographicCamera(-1.5,1.5,1.15,-1.15,.01,100)
R.setSize(520,398);R.setClearColor(0xe4edf4);document.body.appendChild(R.domElement)
C.position.set(3.2,2.1,-4);C.lookAt(0,.92,0)
const skins=new MinecraftSkinRegistry(), geo=new PlayerSkinGeometryCache(), items=new ItemVisualFactory()
const v=new PlayerVisual(skins,geo,items,DEFAULT_PLAYER_APPEARANCE)
S.add(v.root,new T.HemisphereLight(0xffffff,0xccccee,2));const light=new T.DirectionalLight(0xffffff,2);light.position.set(-2,4,-3);S.add(light)
const grid=new T.GridHelper(16,32,0x7996ac,0xadc2d4);S.add(grid)
const frame=(vx,vz,yaw=0)=>({viewYaw:yaw,viewPitch:0,onGround:true,velocityX:vx,velocityZ:vz,verticalVelocity:0,movementSpeed:Math.hypot(vx,vz),sneaking:false,sprinting:false,mining:false,swordBlocking:false,bowCharge:0,foodUseProgress:0,hurtFlash:0,invisible:false,deathProgress:0})
const phase=[]
for(let fps of [12,30,60,144])for(let [mode,vx,vz] of [['forward',0,-pace],['strafe',pace,0],['back',0,pace],['fast',0,-8],['reverse',0,-pace],['turn',0,-pace],['cps20',0,0]]){
 v.animator.reset(0)
 let prev,pp,pa,x=0,z=0,slip=0,count=0,peak=0,arm=[],headError=0,legs=[],time=0
 for(let n=0;n<fps*3;n++){
   const t=n/fps,dir=mode==='reverse'&&t>=1? -1:1, yaw=mode==='turn'&&t>=1?Math.PI:0
   x+=vx/fps;z+=dir*vz/fps
   if(mode==='cps20')while(time<=t){v.swing();time+=.05}
   v.root.position.set(x,0,z)
   const p=v.update(1/fps,frame(vx,dir*vz,yaw))
   const foot=v.rig.rightLeg.localToWorld(new T.Vector3(0,-12*1.8/32,0))
   if(n>=fps*.5){
    const ang=yaw-p.bodyYaw-p.headYaw
    headError=Math.max(headError,Math.abs(Math.atan2(Math.sin(ang),Math.cos(ang))))
    if(prev&&prev.y<.05&&foot.y<.05){slip+=Math.hypot(foot.x-prev.x,foot.z-prev.z);count++}
    peak=Math.max(peak,Math.abs(p.rightLegX-pp.rightLegX))
    arm.push(p.rightArmX);legs.push(p.rightLegX)
   }
   prev=foot;pp=p
 }
 phase.push({fps,mode,footPairs:count,slip:count?slip*fps/count:null,peak,headError,armRange:Math.max(...arm)-Math.min(...arm),legEnd:legs.at(-1),cycles:legs.filter((x,i)=>x>0&&legs[i-1]<=0).length})
}
v.root.position.set(0,0,0);v.animator.reset(0);v.setHeldItem('diamond_sword')
let n=0
window.draw=(target)=>{
 while(n<=target){
  let k=Math.floor(n/60),vx=k===1?pace:0,vz=k===0?-pace:k===2?pace:0
  if(k===3&&n%3===0)v.swing()
  const state={...frame(vx,vz),knocked:k===4&&n<270,onGround:k!==4||n>=270}
  v.root.position.y=k===4&&n<270?.25*Math.sin((n-240)*Math.PI/30):0
  v.update(1/60,state);grid.position.x-=vx/60;grid.position.z-=vz/60
  n++
 }
 R.render(S,C)
}
window.numbers=phase;window.ready=()=>!!v.baseMaterial.map.image?.width
