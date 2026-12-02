/**
 * This phone's push token once registered. The API gets it on every call
 * (`x-push-token`), so a timer change made here isn't pushed back here.
 */
let token: string | null = null

export const getPushToken = () => token
export const setPushToken = (t: string | null) => {
  token = t
}
