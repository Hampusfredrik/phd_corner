/**
 * All interface text lives here, so the site can be translated (for example to Swedish) later
 * by swapping this one object.
 */
export const t = {
  siteName: 'The PhD corner',
  login: {
    title: 'Log in',
    heading: 'Welcome to The PhD corner',
    intro: 'A private reading corner for our group. Enter the group password to continue.',
    passwordLabel: 'Group password',
    submit: 'Log in',
    wrongPassword: 'That password is not right. Please try again.',
    tooManyAttempts: 'Too many attempts from your network. Please wait 15 minutes and try again.',
    inviteInvalid: 'This invite link is not valid any more. Ask the group for a new link, or log in with the password.',
  },
  admin: {
    loginTitle: 'Admin',
    loginHeading: 'Admin',
    loginIntro: 'Enter the admin password to manage tags, people and papers.',
    passwordLabel: 'Admin password',
    submit: 'Unlock admin',
    wrongPassword: 'That admin password is not right.',
    placeholder: 'You are logged in as admin. The admin tools arrive in phase 4.',
  },
  home: {
    title: 'The PhD corner',
    placeholder: 'You are logged in. The feed arrives in phase 3.',
  },
  logout: 'Log out',
  errors: {
    unauthorized: 'Please log in first.',
    forbidden: 'This request was blocked.',
    notFound: 'Page not found.',
  },
} as const;
