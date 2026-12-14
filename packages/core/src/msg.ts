// Marks English messages for the admin translation catalog (`locale:extract` scans core).
// Identity on purpose: the API keeps answering in English; the admin translates at display time.
export const msg = (message: string): string => message
