// Єдина точка імпорту GSAP: плагіни реєструються тут один раз.
import { gsap } from 'gsap';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollToPlugin, ScrollTrigger, SplitText);

export { gsap, ScrollTrigger, SplitText };
