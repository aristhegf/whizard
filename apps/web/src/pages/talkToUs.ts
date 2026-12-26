const NUMBER = "2349161294881";
const MESSAGE =
  "Hi Whizard! I'd like to use Whizard for my organization or event. Can we talk about a plan?";

/** WhatsApp, with a message ready to send, for groups bigger than the plans cover. */
export const TALK_TO_US = `https://wa.me/${NUMBER}?text=${encodeURIComponent(MESSAGE)}`;
