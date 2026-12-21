export const helpSections = [
  {
    id: 'register',
    title: 'Create an account and verify email',
    body: 'Register with your email and a password, then open the verification link. You need a verified account before you can sign in.',
  },
  {
    id: 'signin',
    title: 'Sign in and recover a password',
    body: 'Sign in with your email and password. If you forget the password, request a reset link. Resetting a password signs out other sessions.',
  },
  {
    id: 'security',
    title: 'Account security and MFA',
    body: 'Members can change a password and review sessions. Staff accounts must enroll an authenticator app. Recovery codes can be used if the authenticator is unavailable.',
  },
  {
    id: 'preferences',
    title: 'Reading preferences and interests',
    body: 'After the first verified sign-in you can choose up to five reading interests or skip. Interests only change order; they never hide articles. You can update them later in settings.',
  },
  {
    id: 'follow',
    title: 'Follow authors',
    body: 'Signed-in readers can follow an author from the author profile. Following is private to your account and appears in your following list.',
  },
  {
    id: 'saved',
    title: 'Bookmarks and reading history',
    body: 'Save articles to your reading list. Reading history is optional and stays off until you enable it. Clearing history does not change analytics consent.',
  },
  {
    id: 'search',
    title: 'Search',
    body: 'Search published titles, subtitles, categories, topics, tags and author names. Search covers published metadata, not the full article body. Search result pages are not indexed.',
  },
  {
    id: 'discussion',
    title: 'Reactions, comments and reports',
    body: 'Signed-in readers can like or dislike an article, comment, reply, and report a comment. Authors cannot react to their own articles. Moderators review reports.',
  },
  {
    id: 'author',
    title: 'Become an author',
    body: 'A signed-in member can complete author onboarding with a display name, username, private date of birth, optional bio and topics. No staff approval is required to start drafting.',
  },
  {
    id: 'submit',
    title: 'Submit an article for review',
    body: 'Draft in the creator workspace. Autosave keeps the working copy. Submit when the article is ready. Editors may request changes, reject, approve and publish. Publication is not guaranteed.',
  },
  {
    id: 'images',
    title: 'Image uploads',
    body: 'Use JPEG, PNG or WebP. Animated images are not supported. Account photos may be up to 2 MB. Article and category images may be up to 5 MB.',
  },
  {
    id: 'privacy',
    title: 'Analytics and privacy preferences',
    body: 'Optional website and search analytics stay off until you allow them. Guests can reopen Privacy preferences from the footer. Members can change the same choice in account settings. Turning analytics off stops future measurement and does not delete analytics already collected.',
  },
  {
    id: 'support',
    title: 'Contact support',
    body: 'Use the contact page for general inquiries or support. There is no contact form on the site; email is the current channel.',
  },
] as const;
