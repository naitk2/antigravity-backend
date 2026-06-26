const cloudinary = require('cloudinary').v2;

// 1. Configure Cloudinary
cloudinary.config({
  cloud_name: 'dbidykk4a', // ← replace this
  api_key: '982826199143664', // ← replace this
  api_secret: '55qapRJG7SKnRYp2-nVZw28ibaA', // ← replace this
  secure: true
});

async function run() {
  try {
    // 2. Upload an image
    console.log('Uploading image...');
    const uploadResult = await cloudinary.uploader.upload('https://res.cloudinary.com/demo/image/upload/v1312461204/sample.jpg', {
      public_id: 'onboarding_sample'
    });
    console.log('Upload successful!');
    console.log('Secure URL:', uploadResult.secure_url);
    console.log('Public ID:', uploadResult.public_id);
    console.log('--------------------------------------');

    // 3. Get image details
    console.log('Fetching image details...');
    const details = await cloudinary.api.resource(uploadResult.public_id);
    console.log('Width:', details.width);
    console.log('Height:', details.height);
    console.log('Format:', details.format);
    console.log('File size (bytes):', details.bytes);
    console.log('--------------------------------------');

    // 4. Transform the image
    // Generating a URL that automatically sets the best format (f_auto) and quality (q_auto) based on the requesting browser
    console.log('Generating transformed URL...');
    const transformedUrl = cloudinary.url(uploadResult.public_id, {
      fetch_format: 'auto', // f_auto
      quality: 'auto'       // q_auto
    });

    console.log('Done! Click link below to see optimized version of the image. Check the size and the format.');
    console.log(transformedUrl);

  } catch (error) {
    console.error('Error during execution:', error);
  }
}

run();
