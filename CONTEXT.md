# Bookamat

Bookkeeping for Austrian businesses with cash basis accounting, as offered by Bookamat.

## Language

**Package**:
The books of a user for one country and one calendar year. Every record belongs to exactly one package.
_Avoid_: Fiscal year, workspace

**Booking**:
An income or expense that is relevant for taxes. It is booked, open, deleted or imported.
_Avoid_: Transaction, entry

**Line**:
One amount of a booking with its own accounts and tax rate. A booking has 1 to 10 lines.
_Avoid_: Position, item

**Open booking**:
A booking without a date, usually an invoice that is not paid yet.
_Avoid_: Draft, pending booking

**Imported booking**:
A booking that came from a bank import and is not booked yet. It can not be changed, only replaced by a new booking.
_Avoid_: Draft

**Predefined account**:
A cost or purchase tax account that Bookamat offers to everyone. It has to be activated before it can be used.

**Activated account**:
A predefined account that the user has activated. It has its own ID, which is the one bookings refer to.

**Cost account** (Steuerkonto):
Says what an amount was for and where it appears in the income tax return.
_Avoid_: Category

**Purchase tax account** (Umsatzsteuerkonto):
Says how the VAT of an amount is treated and which tax rates are allowed.
_Avoid_: VAT code

**Bank account** (Zahlungsmittelkonto):
Where the money went or came from, including credit cards and cash.

**Asset** (Anlage):
Something the business uses for several years and deducts bit by bit.
_Avoid_: Inventory
