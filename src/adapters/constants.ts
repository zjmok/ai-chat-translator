/** Shared DOM attribute constants for adapters */

/** Marks an element as already translated */
export const TRANSLATED_ATTR = "data-lf-translated"

/** Stores a unique message ID on an element */
export const MESSAGE_ID_ATTR = "data-lf-msg-id"

/** Stores the original text before translation */
export const ORIGINAL_TEXT_ATTR = "data-lf-original-text"
/** CamelCase form for dataset access: element.dataset[ORIGINAL_TEXT_KEY] */
export const ORIGINAL_TEXT_KEY = "lfOriginalText"

/** Stores the user's original input text */
export const USER_TEXT_ATTR = "data-lf-user-text"
/** CamelCase form for dataset access: element.dataset[USER_TEXT_KEY] */
export const USER_TEXT_KEY = "lfUserText"

/** Marks a send button as loading during translation */
export const LOADING_ATTR = "data-lf-loading"
