import { t } from '../lib/words'
import { CopyLink } from './CopyLink'

/** Shows the link once it is made. The secret is after the #, so it never reaches a server's logs. */
export const RestoreLink = ({ token }: { token: string }) => <CopyLink label={t('Your restore link')} link={`${window.location.origin}/restore#${token}`} />
