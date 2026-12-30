import { ImageResponse } from 'next/og';

export function GET(req: Request) {
  const size=new URL(req.url).searchParams.get('size')==='192'?192:512;
  return new ImageResponse(
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',background:'linear-gradient(145deg,#505050,#090909 70%)'}}>
      <svg width={size*.62} height={size*.62} viewBox="0 0 100 100" fill="none" stroke="white" strokeWidth="6">
        <rect x="6" y="18" width="88" height="64" rx="13"/>
        <path d="M8 27L45 53Q50 57 55 53L92 27"/>
      </svg>
    </div>,{width:size,height:size});
}
