/**
 * EDIT ME: every piece of hand-written copy on streeter.cc lives in this file.
 *
 * Cocktails, tonight's menu and the open / closed status come from Bar Assistant through the API,
 * so you never edit drinks here. Change the words below, save, and redeploy.
 * House style: no emojis, no em dashes (use a plain hyphen).
 */

export const site = {
  name: 'Streeters',
  url: 'https://streeter.cc',
  tagline: 'A small home bar with a big back bar.',
  description:
    'Streeters is a home cocktail bar. See what is shaking tonight, browse the cocktail library, and order a drink from your phone.',

  hero: {
    eyebrow: 'A home cocktail bar',
    title: 'Good drinks, close friends, low lights.',
    lede: 'Tonight\'s menu is pulled straight from the back bar. Pick something, tell us your name, and we will call it out when it is ready.',
    primaryCta: 'See tonight\'s menu',
    secondaryCta: 'Browse the library',
  },

  about: {
    title: 'About the bar',
    paragraphs: [
      'Hi, I\'m Cody, and this is my home bar. I like making cocktails, and I hope you enjoy them.',
      'If you don\'t like anything on the menu, just ask. I\'ll make you whatever you want.',
    ],
    facts: [
      { label: 'Where', value: 'Invite only - ask a friend of the bar' },
      { label: 'When', value: 'Whenever the light above says Open' },
      { label: 'House rule', value: 'Tip in stories, not cash' },
    ],
    contactTitle: 'Get in touch',
    contact: 'Questions, or a bottle I should try? Ask me in person or send me a message.',
  },

  menu: {
    title: 'Tonight\'s menu',
    lede: 'What the bar is pouring right now. Order from your phone and we will bring it out.',
    closedNote: 'The bar is closed right now, but you can still look around. Ordering opens when the light comes on.',
    empty: 'Tonight\'s menu has not been set yet. Check back soon.',
    more: {
      title: 'Everything we can make',
      text: 'Not feeling the menu? Order any drink we have the bottles for.',
      cta: 'See everything we can make',
    },
  },

  featured: {
    eyebrow: 'Drink of the week',
    cta: 'See the drink',
  },

  library: {
    title: 'The library',
    lede: 'Every drink we know how to make.',
    ordering: 'You can order any drink here that is on the shelf. Not sure? Tonight\'s menu is the place to start.',
    // Without a sign-in the page has four drinks, and this below them.
    locked: {
      title: 'More drinks behind the bar',
      text: (more: number) => `Sign in to see the other ${more === 1 ? 'one' : more}. Scan the card at the bar, or use the guest password.`,
    },
  },

  shelf: {
    title: 'The shelf',
    lede: 'What is standing behind the bar. Spot a favorite? Ask for it by name.',
    empty: 'The shelf has not been filled in yet. Check back soon.',
    signIn: 'Scan the card at the bar, or use the guest password.',
  },

  signIn: {
    title: 'Sign in',
    // Also true for an old card, a code that was switched off, and the site on an iPhone's Home Screen, where scanning can't help.
    lede: 'Type the password from the card, or the one Cody gave you. No password on your card? Ask at the bar.',
    hint: 'Party guests can order. Friends of the bar also see full specs.',
  },

  specHint: 'Sign in as a friend of the bar to see amounts, method and the full spec.',

  footer: {
    note: 'Please drink responsibly. Get home safe.',
  },
} as const;

export type Site = typeof site;
