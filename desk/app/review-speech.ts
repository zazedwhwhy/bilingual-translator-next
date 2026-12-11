export function reviewSpeech(word: string, alive: () => boolean, onError: () => void) {
  const synth = window.speechSynthesis;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(timer);
    synth?.removeEventListener("voiceschanged", play);
    synth?.cancel();
  }
  function play() {
    if (!synth || !alive()) return;
    cancel();
    const english = synth.getVoices().filter(voice => /^en(?:-|$)/i.test(voice.lang));
    const voice = english.find(voice => voice.localService) ?? english[0];
    const utterance = new SpeechSynthesisUtterance(word);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "en-US";
    utterance.onerror = event => {
      if (alive() && !["canceled","interrupted"].includes(event.error)) onError();
    };
    synth.speak(utterance);
  }
  function speak() {
    if (!synth) {onError(); return;}
    cancel();
    if (synth.getVoices().length) {play(); return;}
    synth.addEventListener("voiceschanged",play,{once:true});
    timer = setTimeout(play,450);
  }
  return {speak,cancel};
}
