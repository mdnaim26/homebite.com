# Frontend design blueprint from GROUP6_DIAGRAMS.pdf

## Shared public screens
- Landing page
- Register / Login

## Buyer screens (Use Case page 3)
- Dashboard
- Find stores and food
- Store and menu details
- Cart
- Checkout: choose HOME_DELIVERY or SELF_PICKUP, then payment
- Order history and order tracking
- Notifications
- Profile
- Confirm collection/delivery
- Reviews

## Seller screens (Use Case page 4)
- Dashboard
- Store management and submit for approval
- Food and category management
- Food availability
- View / accept / reject orders
- Preparation status and mark ready
- Handover to rider OR confirm customer pickup
- Sales report

## Delivery man screens (Use Case page 5)
- Dashboard and availability
- View / accept delivery request
- View store location and buyer address
- Pickup food
- Share GPS location
- Update status and complete delivery
- Delivery history

## Admin screens (Use Case page 6)
- Dashboard
- User management
- Seller verification
- Store approval/rejection
- Food listing management
- Order and delivery monitoring
- Payment and commission monitoring
- Complaints and reviews
- Reports

## Domain model alignment (Class Diagrams pages 7–9)
- User and role values: BUYER, SELLER, DELIVERY_MAN, ADMIN
- Store belongs to a seller; Food belongs to a store and category
- CustomerOrder belongs to one buyer and one store
- OrderItem stores purchase-time unit price
- Cart and CartItem are separate from CustomerOrder and OrderItem
- Delivery is created only for HOME_DELIVERY; SELF_PICKUP has no assigned rider
- DeliveryLocation stores latitude, longitude and recorded_at
