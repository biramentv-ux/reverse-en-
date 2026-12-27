// Cruise mode: plays the library on decks A and B and crossfades between tracks.
export class Cruise{
  constructor(io,{fade=8,preload=4}={}){this.io=io;this.fade=fade;this.preload=preload;this.on=false;this.busy=false;}
  async start(){
    if(this.on)return;
    const playing=[0,1].filter(i=>this.io.playing(i));
    if(playing.length>1)throw new Error('Stop one of decks A and B before starting Cruise.');
    this.from=playing[0]??0;this.next=null;this.fadeStart=null;
    if(!playing.length){
      const track=this.io.nextTrack(null);if(!track)throw new Error('Cruise needs tracks with audio in the library.');
      if(await this.io.load(this.from,track)===false)throw new Error('Cruise could not load the first track.');
      this.io.play(this.from);
    }
    this.io.crossfade(this.from);this.on=true;
  }
  stop(){this.on=false;this.fadeStart=null;this.next=null;}
  async tick(){
    if(!this.on||this.busy)return;
    this.busy=true;
    try{
      const io=this.io,from=this.from,to=1-from;
      if(this.fadeStart!==null){
        const part=Math.min(1,(io.now()-this.fadeStart)/this.fade);
        io.crossfade(from+(to-from)*part);
        if(part===1){io.pause(from);this.from=to;this.fadeStart=null;this.next=null;}
        return;
      }
      const track=io.track(from);if(!track)return this.stop();
      // A pause by the DJ holds Cruise; a finished track moves on.
      const ended=!io.playing(from)&&io.position(from)>=io.duration(from)-.1;
      if(!io.playing(from)&&!ended)return;
      const start=track.fadeOut>0&&track.fadeOut<io.duration(from)?track.fadeOut:Math.max(0,io.duration(from)-this.fade);
      const left=start-io.position(from);
      if(!this.next&&(left<=this.preload||ended)){
        const next=io.nextTrack(track);
        if(!next||io.playing(to))return;
        if(await io.load(to,next)===false)return this.stop();
        if(!this.on)return;
        if(next.fadeIn>0)io.seek(to,next.fadeIn);
        this.next=next;
      }
      if(this.next&&(ended||io.position(from)>=start)){io.play(to);this.fadeStart=io.now();}
    }finally{this.busy=false;}
  }
}
