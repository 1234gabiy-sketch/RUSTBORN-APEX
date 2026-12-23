const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function stepVehicle(state, controls, dt, obstacles = []) {
  const kind=state.kind==='buggy'?'buggy':'moto';
  const maxSpeed=kind==='buggy'?19:15;
  const acceleration=kind==='buggy'?12:10;
  const turnRate=kind==='buggy'?1.65:2.05;
  const throttle=clamp(Number(controls.throttle)||0,-1,1);
  const steering=clamp(Number(controls.steering)||0,-1,1);
  let speed=clamp((Number(state.speed)||0)+throttle*acceleration*dt,-maxSpeed*.42,maxSpeed);
  speed*=Math.exp(-(Math.abs(throttle)>.05?.42:1.35)*dt);
  const grip=clamp(Math.abs(speed)/3.5,0,1);
  const rotation=(Number(state.rotation)||0)-steering*turnRate*grip*dt*(speed<0?-1:1);
  const x=Number(state.x)||0,z=Number(state.z)||0;
  let nextX=clamp(x-Math.sin(rotation)*speed*dt,-124,124);
  let nextZ=clamp(z-Math.cos(rotation)*speed*dt,-124,124);
  const footprint=kind==='buggy'?{x:1.25,z:1.7}:{x:.48,z:1.05};
  const blocked=obstacles.some((obstacle)=>Math.abs(nextX-obstacle.x)<obstacle.halfX+footprint.x&&Math.abs(nextZ-obstacle.z)<obstacle.halfZ+footprint.z);
  if(blocked){nextX=x;nextZ=z;speed*=-.16;}
  return {x:nextX,z:nextZ,rotation,speed,blocked};
}
